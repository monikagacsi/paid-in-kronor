# Paid in Kronor

A free web page where freelancers record payouts from any platform and see them in SEK. Payout data stays on the user's own device, and there is no login.

**Status:** early build. You can add, change and delete payouts and see them by month and year. You can import a CSV file from any platform and undo the import. You can see a rough tax estimate for a Swedish sole trader, for 2026 and 2027. You can export a month or a year as CSV or PDF, and find the right Skatteverket pages to pay and declare. You can save an encrypted backup, restore it, and lock the page with a passphrase.

## Run it

Needs Node 24.2 or newer.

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

## Exchange rates

`public/rates.json` holds Riksbanken's daily rates since the end of 2025. A [scheduled job](.github/workflows/rates.yml) adds the new ones on weekdays after 16:15 Swedish time. If anything looks wrong, the job stops and the old file stays. To run it by hand:

```bash
npm run rates
```

Source: Sveriges Riksbank. The rates are indicative only, and this project has no connection to Riksbanken.

## Before you share it

Fill in your name and email in [src/owner.ts](src/owner.ts). A postal address is optional. Until then, the page "About and legal" says that the contact details are missing.

## Links to Skatteverket

Every outside link is in [src/lib/links.ts](src/lib/links.ts) or in `data/tax`. A [weekly job](.github/workflows/links.yml) opens them all and fails if a page is gone or has moved. A site that refuses automated visits is listed as "check by hand". To run it yourself:

```bash
npm run links
```

## How the privacy promise is tested

Payouts are stored in the browser's IndexedDB. The optional lock and the backup file both use AES-256-GCM, with a key made from the passphrase by PBKDF2 (SHA-256, 600,000 rounds). The browser does the encryption itself, in [src/lib/crypto.ts](src/lib/crypto.ts).

Every page test is also a privacy test. It fails if the page contacts another address, sends anything along with a request, or puts an amount, platform name or note in one. It also fails if the browser had to block an attempt.

The watcher is in [tests/page/privacy-guard.ts](tests/page/privacy-guard.ts), and [its own tests](tests/page/privacy-guard.spec.ts) leak on purpose to prove that it notices. The browser rule that blocks other addresses is in [public/_headers](public/_headers).

## Licence

[MIT](LICENSE). The fonts and Papa Parse, which reads the CSV files, have [their own licences](public/licences).
