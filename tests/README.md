# Site tests

These check the published files in `docs/` for acceptance cases S1 and S3 against a stub waitlist. They need Node 22 or newer and Google Chrome. Set `CHROME_PATH` to use another Chromium build.

```sh
cd tests
npm ci
npm test
```

## Before publishing

GitHub Pages serves `docs/` from `main`, so merging publishes it. Until a service is configured, the form tells everyone “We couldn’t confirm your signup. Please try again.”

1. Set `data-waitlist-endpoint` in `docs/index.html` to the HTTPS origin of the waitlist service. This value is public.
2. Make `privacy@manybody.systems` a working mailbox for removal requests. The page does not show it. To use another address, change `contact` in `check-release.mjs`.
3. Run `npm run check:release`. It checks both and submits nothing.
4. If you changed `site.css`, `orbits.js` or `waitlist.js`, raise the `?v=` numbers in `docs/index.html` and `site.test.mjs`. Browsers keep using their cached copy otherwise.

Keep signups, admin tokens and exports out of this public repository.
