// Runs the published files in Chrome against a stub waitlist. Synthetic addresses only.
import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, join } from 'node:path';
import { after, before, beforeEach, describe, it } from 'node:test';
import puppeteer from 'puppeteer-core';

const docs = join(import.meta.dirname, '../docs');
const EMAIL = 'canary.person@example.test';
const TOKEN = 'opaque-synthetic-token';
const JOINED = 'You’re on the list. We’ll email you when a spot opens.';
const FAILED = 'We couldn’t confirm your signup. Please try again.';
const LIMITED = 'Too many attempts. Please try again in a few minutes.';
const TYPES = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml' };

const ok = (response) => reply(response, 200, { status: 'ok', message: JOINED, followup_token: TOKEN });
const reply = (response, status, body) =>
  response.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body));

let server, browser, page, origin, answer, configured;
let posts, urls, consoleText;

before(async () => {
  server = createServer(async (request, response) => {
    if (request.method === 'POST') {
      let body = '';
      for await (const chunk of request) body += chunk;
      posts.push({ path: request.url, headers: request.headers, body: JSON.parse(body) });
      return answer(response, posts.length);
    }
    const path = new URL(request.url, origin).pathname;
    try {
      let file = await readFile(join(docs, path === '/' ? 'index.html' : path));
      if (path === '/') {
        file = String(file).replace(
          /data-waitlist-endpoint="[^"]*"/,
          `data-waitlist-endpoint="${configured ? origin : ''}"`,
        );
      }
      response.writeHead(200, { 'content-type': TYPES[extname(path) || '.html'] }).end(file);
    } catch {
      response.writeHead(404).end();
    }
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  origin = `http://127.0.0.1:${server.address().port}`;
  browser = await puppeteer.launch(
    process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' },
  );
});

after(async () => {
  await browser?.close();
  server.closeAllConnections();
  server.close();
});

beforeEach(async () => {
  await page?.close();
  [posts, urls, consoleText, answer, configured] = [[], [], [], ok, true];
  page = await browser.newPage();
  page.on('request', (request) => urls.push(request.url()));
  page.on('console', (message) => consoleText.push(message.text()));
  page.on('pageerror', (error) => consoleText.push(String(error)));
});

const open = async (width = 1440) => {
  await page.setViewport({ width, height: 900 });
  await page.goto(origin);
};
const text = (selector) => page.$eval(selector, (element) => element.textContent.trim());
const visible = (selector) => page.$eval(selector, (element) => element.checkVisibility());
const submit = async (address) => {
  await page.$eval('#email', (input) => (input.value = ''));
  await page.type('#email', address);
  await page.keyboard.press('Enter');
};
const status = (expected, selector = '#signup-status') =>
  page.waitForFunction((s, e) => document.querySelector(s).textContent === e, {}, selector, expected);

describe('S1 first screen', () => {
  it('shows only the wordmark, the headline and the waitlist form', async () => {
    await open();
    const body = (await page.$eval('body', (element) => element.innerText)).replace(/\s+/g, ' ').trim();
    assert.equal(body, 'Scaling intelligence efficiently Join waitlist');
    assert.equal(await page.$eval('.wordmark', (image) => image.alt), 'Manybody Systems');
    assert.equal((await page.$$('a, header, footer')).length, 0);
    const controls = await page.$$eval('input, button', (elements) =>
      elements.filter((element) => element.checkVisibility()).map((element) => element.id || element.textContent));
    assert.deepEqual(controls, ['email', 'Join waitlist']);
  });

  it('versions its assets so browsers skip older cached copies', async () => {
    await open();
    for (const file of ['site.css', 'orbits.js', 'waitlist.js']) {
      assert.ok(urls.includes(`${origin}/${file}?v=2`), file);
    }
  });

  for (const width of [320, 375, 800, 801, 1440]) {
    it(`fits ${width}px in every form state`, async () => {
      await open(width);
      const clipped = () =>
        page.evaluate(() => {
          const wide = document.documentElement.scrollWidth > innerWidth;
          const cut = [...document.querySelectorAll('body *')].filter((element) => {
            if (!element.checkVisibility() || element.matches('#orbits, .orbits-stage')) return false;
            const { left, right } = element.getBoundingClientRect();
            const overflows = element.scrollWidth > element.clientWidth + 1 && element.clientWidth > 0;
            return left < 0 || right > innerWidth + 0.5 || (overflows && !element.matches('main, input'));
          });
          return [wide && 'page', ...cut.map((element) => element.outerHTML.slice(0, 90))].filter(Boolean);
        });
      assert.deepEqual(await clipped(), []);
      await submit('bad');
      await status('Enter a valid email address.');
      assert.deepEqual(await clipped(), []);
      await submit(EMAIL);
      await status(JOINED);
      assert.ok(await visible('#followup'));
      assert.deepEqual(await clipped(), []);
    });
  }

  for (const width of [320, 375, 800, 801, 1440]) {
    it(`fills one screen at ${width}px and holds still when a message appears`, async () => {
      await open(width);
      const layout = () =>
        page.evaluate(() => ({
          height: document.documentElement.scrollHeight,
          boxes: ['.wordmark', 'h1', '#email', '#signup button', '#orbits'].map((selector) => {
            const { x, y, width, height } = document.querySelector(selector).getBoundingClientRect();
            return { selector, x, y: y + scrollY, width, height };
          }),
        }));
      const before = await layout();
      assert.equal(before.height, 900);
      assert.ok(before.boxes[0].y >= 32, 'the wordmark is too close to the top edge');

      await submit('bad');
      await status('Enter a valid email address.');
      assert.deepEqual(await layout(), before);

      let release;
      const requested = new Promise((resolve) => {
        answer = (response) => {
          release = () => reply(response, 429, { status: 'error' });
          resolve();
        };
      });
      await submit(EMAIL);
      await requested;
      assert.equal(await text('#signup button'), 'Joining…');
      assert.deepEqual(await layout(), before);
      release();
      await status(LIMITED);
      assert.deepEqual(await layout(), before);

      answer = ok;
      await submit(EMAIL);
      await status(JOINED);
      assert.deepEqual((await layout()).boxes.slice(0, 2), before.boxes.slice(0, 2));
    });
  }

  it('works from the keyboard with visible focus throughout', async () => {
    await open(375);
    const focus = () =>
      page.evaluate(() => {
        const element = document.activeElement;
        const outline = (node) => {
          const style = getComputedStyle(node);
          return style.outlineStyle !== 'none' && parseFloat(style.outlineWidth) >= 3;
        };
        return {
          name: element.id || element.textContent.trim(),
          ring: outline(element) || (!!element.closest('.field') && outline(element.closest('.field'))),
        };
      });
    const tab = async () => {
      await page.keyboard.press('Tab');
      const { name, ring } = await focus();
      assert.ok(ring, `no focus ring on ${name}`);
      return name;
    };
    assert.deepEqual([await tab(), await tab()], ['email', 'Join waitlist']);

    await page.focus('#email');
    await page.keyboard.type(EMAIL);
    await page.keyboard.press('Tab');
    await page.keyboard.press('Space');
    await status(JOINED);
    assert.equal((await focus()).name, 'followup-title');
    await tab();
    await page.keyboard.type('my own loop');
    await page.keyboard.press('Enter');
    await status('Thanks. We saved your answers.', '#followup-status');
  });

  it('exposes names, roles and status messages to assistive technology', async () => {
    await open();
    assert.ok(await page.$('::-p-aria([name="Email address"][role="textbox"])'));
    assert.ok(await page.$('::-p-aria([name="Join waitlist"][role="button"])'));
    const live = await page.$eval('#signup-status', (element) => [element.role, element.ariaLive]);
    assert.deepEqual(live, ['status', 'polite']);
    await submit('bad');
    const email = await page.$eval('#email', (input) => [input.ariaInvalid, input.getAttribute('aria-describedby')]);
    assert.deepEqual(email, ['true', 'signup-status']);
  });

  it('is complete and still under reduced motion', async () => {
    await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
    await open();
    const moving = await page.$$eval('*', (elements) =>
      elements.filter((element) => {
        const style = getComputedStyle(element);
        return style.animationName !== 'none' || parseFloat(style.transitionDuration) > 0;
      }).length);
    assert.equal(moving, 0);
    assert.ok(await visible('#signup'));

    const orbits = async () => {
      await new Promise((resolve) => setTimeout(resolve, 200));
      return page.$eval('#orbits', (canvas) => canvas.toDataURL());
    };
    const still = await orbits();
    const blank = await page.$eval('#orbits', ({ width, height }) =>
      Object.assign(document.createElement('canvas'), { width, height }).toDataURL());
    assert.ok(still !== blank, 'the orbits are not drawn');
    assert.ok((await orbits()) === still, 'the orbits move');
    await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'no-preference' }]);
    assert.ok((await orbits()) !== still, 'the orbits do not start');
  });
});

describe('S3 form states', () => {
  it('rejects a malformed address without a request, then recovers', async () => {
    await open();
    for (const bad of ['', 'plain', 'name@host', 'a b@example.test']) {
      await submit(bad);
      await status('Enter a valid email address.');
    }
    assert.equal(posts.length, 0);
    await submit(EMAIL);
    await status(JOINED);
  });

  it('shows the server’s rejection of an address the browser accepted', async () => {
    answer = (response) => reply(response, 400, { status: 'error', code: 'invalid_email' });
    await open();
    await submit(EMAIL);
    await status('Enter a valid email address.');
  });

  it('shows a pending state and sends one request for repeated submits', async () => {
    let release;
    answer = (response) => (release = () => ok(response));
    await open();
    await submit(EMAIL);
    await page.waitForFunction(() => document.querySelector('#signup button').textContent === 'Joining…');
    await page.keyboard.press('Enter');
    await page.keyboard.press('Enter');
    release();
    await status(JOINED);
    assert.equal(posts.length, 1);
  });

  const dropped = (response) => response.socket.destroy();
  for (const [name, broken, message] of [
    ['a dropped reply', dropped, FAILED],
    ['a failed write', (response) => reply(response, 503, { status: 'error' }), FAILED],
    ['a 200 that is not a confirmation', (response) => reply(response, 200, {}), FAILED],
    ['a captive portal page', (response) => response.writeHead(200).end('<html>'), FAILED],
    ['a 500 claiming success', (response) => reply(response, 500, { status: 'ok' }), FAILED],
    ['throttling', (response) => reply(response, 429, { status: 'error' }), LIMITED],
  ]) {
    it(`keeps the address and recovers after ${name}`, async () => {
      answer = broken;
      await open();
      await submit(EMAIL);
      await status(message);
      assert.equal(await page.$eval('#email', (input) => input.value), EMAIL);
      assert.equal(await visible('#followup'), false);
      answer = ok;
      await page.keyboard.press('Enter');
      await status(JOINED);
    });
  }

  it('keeps the address and recovers after going offline', async () => {
    await open();
    await page.setOfflineMode(true);
    await submit(EMAIL);
    await status(FAILED);
    assert.equal(await page.$eval('#email', (input) => input.value), EMAIL);
    await page.setOfflineMode(false);
    await page.keyboard.press('Enter');
    await status(JOINED);
  });

  it('never claims success before an endpoint is configured', async () => {
    configured = false;
    await open();
    await submit(EMAIL);
    await status(FAILED);
    assert.equal(posts.length, 0);
  });

  it('retries the optional answers and sends them with only the token', async () => {
    await open();
    await submit(EMAIL);
    await status(JOINED);
    await page.click('#followup button');
    await status('Add at least one answer.', '#followup-status');
    await page.type('[data-answer=harness]', ' my own loop ');
    answer = (response) => reply(response, 503, { status: 'error' });
    await page.click('#followup button');
    await status('We couldn’t save your answers. Please try again.', '#followup-status');
    answer = (response) => reply(response, 200, { status: 'ok' });
    await page.click('#followup button');
    await status('Thanks. We saved your answers.', '#followup-status');
    assert.deepEqual(posts.at(-1).body, { followup_token: TOKEN, harness: 'my own loop' });
    assert.equal(posts.at(-1).path, '/v1/waitlist/followup');
  });
});

describe('S3 privacy', () => {
  it('sends the address only in the signup body', async () => {
    await open();
    await submit(EMAIL);
    await status(JOINED);
    await page.type('[data-answer=model]', 'x');
    await page.keyboard.press('Enter');
    await status('Thanks. We saved your answers.', '#followup-status');

    const [signup, ...rest] = posts;
    assert.deepEqual(signup.body, { email: EMAIL });
    const stored = await page.evaluate(async () => [
      location.href, document.cookie, JSON.stringify({ ...localStorage, ...sessionStorage }),
      JSON.stringify(await indexedDB.databases()), JSON.stringify(await caches.keys()),
      JSON.stringify(history.state), document.documentElement.outerHTML,
      ...[...document.querySelectorAll('input')].map((input) => input.value),
    ]);
    const seen = JSON.stringify([signup.headers, rest, urls, consoleText, stored]);
    assert.ok(!seen.includes('canary'));
    assert.ok(!JSON.stringify([urls, consoleText, stored]).includes(TOKEN));
    assert.deepEqual([...new Set(urls.map((url) => new URL(url).origin))], [origin]);
  });

  it('cannot leak the address into the URL without scripts', async () => {
    await page.setJavaScriptEnabled(false);
    await open();
    await page.type('#email', EMAIL);
    await page.keyboard.press('Enter');
    await new Promise((resolve) => setTimeout(resolve, 300));
    assert.equal(page.url(), `${origin}/`);
    assert.equal(posts.length, 0);
    assert.ok(!urls.join().includes('canary'));
  });

  it('publishes no storage, analytics or email address', async () => {
    for (const file of await readdir(docs)) {
      const source = await readFile(join(docs, file), 'utf8');
      assert.doesNotMatch(source, /localStorage|sessionStorage|indexedDB|document\.cookie|sendBeacon|gtag|console\.\w/, file);
      assert.doesNotMatch(source, /[\w.+-]+@[\w-]+\.[\w.-]*\w/, file);
    }
  });
});
