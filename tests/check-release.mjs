// Fails until the committed page can really accept and remove a signup.
// Sends no signup. Run before publishing docs/.
import { resolveMx } from 'node:dns/promises';
import { readFile } from 'node:fs/promises';

const page = await readFile(new URL('../docs/index.html', import.meta.url), 'utf8');
const endpoint = page.match(/data-waitlist-endpoint="([^"]*)"/)[1];
// The mailbox for removal requests. The page does not show it.
const contact = 'privacy@manybody.systems';
const problems = [];

if (!endpoint.startsWith('https://')) {
  problems.push('data-waitlist-endpoint in docs/index.html needs the HTTPS origin of the waitlist service.');
} else {
  const preflight = await fetch(new URL('/v1/waitlist/signup', endpoint), {
    method: 'OPTIONS',
    headers: {
      origin: 'https://manybody.systems',
      'access-control-request-method': 'POST',
      'access-control-request-headers': 'content-type',
    },
  }).catch(() => undefined);
  if (preflight?.headers.get('access-control-allow-origin') !== 'https://manybody.systems') {
    problems.push(`${endpoint} is unreachable or does not accept requests from https://manybody.systems.`);
  }
}

const mail = await resolveMx(contact.split('@')[1]).catch(() => []);
if (!mail.length) problems.push(`${contact} cannot receive mail. Its domain has no MX record.`);

for (const problem of problems) console.error(`✗ ${problem}`);
if (problems.length) process.exit(1);
console.log('Ready. Now send a test message to the removal contact and join with an address you own.');
