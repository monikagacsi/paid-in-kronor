# Paid in Kronor

A free web page where freelancers record payouts from any platform and see them in SEK. Payout data stays on the user's own device, and there is no login.

**Status:** early build. The page opens, but you can't add payouts yet.

## Run it

Needs Node 22.12 or newer.

```bash
npm ci
npm run dev
```

## Test it

```bash
npx playwright install chromium firefox webkit
npm run test:all
```

| Command | Checks |
| --- | --- |
| `npm run check` | Types |
| `npm test` | Small parts on their own, and the security headers |
| `npm run test:page` | The built page in Chrome, Firefox and Safari, at 1280 and 390 pixels wide |

## How the privacy promise is tested

Every page test is also a privacy test. It fails if the page contacts another address, sends anything along with a request, or puts an amount, platform name or note in one. It also fails if the browser had to block an attempt.

The watcher is in [tests/page/privacy-guard.ts](tests/page/privacy-guard.ts), and [its own tests](tests/page/privacy-guard.spec.ts) leak on purpose to prove that it notices. The browser rule that blocks other addresses is in [public/_headers](public/_headers).

## Licence

[MIT](LICENSE). The fonts have [their own licences](public/licences).
