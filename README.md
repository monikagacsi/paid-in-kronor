# Paid in Kronor

A free web page where freelancers record payouts from any platform and see them in SEK. Payout data stays on the user's own device, and there is no login.

![The payouts page: March 2027 with five payouts, one of them opened to show the sum from 320 USD to 2,560 SEK](docs/images/payouts.png)

- Add payouts by hand, or import a CSV file from any platform
- See each one in SEK, with the rate, its date and where it came from
- Get a rough tax estimate for a Swedish sole trader, for 2026 and 2027
- Export a month or a year as CSV or PDF, and find the right Skatteverket pages to pay and declare
- Save an encrypted backup, and lock the page with a passphrase
- Keep working without a connection after the first visit

| Tax estimate | On a phone |
| --- | --- |
| ![The tax page: set aside about 4,700 SEK, with every step of the calculation](docs/images/tax.png) | ![The payouts page at 390 pixels wide, with stacked rows](docs/images/phone.png) |

Every figure in the pictures is made up. The sources behind every rate and rule are in [docs/SOURCES.md](docs/SOURCES.md).

## The privacy promise

Payouts stay on the user's device. There are no accounts, no database, no analytics, and no fonts or scripts from other sites.

To check it yourself:

1. Open the page, then the browser's developer tools, and choose **Network**.
2. Add a payout. No new request appears.
3. Reload. Every request goes to the page's own address, and none carries anything about the payout.
4. Turn off the network and reload. The page still opens, with your payouts.

The page can't see your records, but the web host sees visitors' IP addresses, as any web host does. An infected computer or a harmful browser extension can read what is on screen.

## Run it

Needs Node 24.2 or newer.

```bash
npm ci
npm run build
npm run preview
```

Then open the address it shows. Payouts belong to that address, so the ones you add on your own computer are separate from those on the published page. A backup file moves them.

To change the code, use `npm run dev` instead.

## Test it

```bash
npx playwright install chromium firefox webkit
npm run test:all
```

| Command | Checks |
| --- | --- |
| `npm run check` | Types |
| `npm test` | Small parts on their own, and the security rules |
| `npm run test:page` | The built page in Chromium, Firefox and WebKit (Safari's engine), at 1280 and 390 pixels wide |

What the tests cover:

| Part | Examples |
| --- | --- |
| Privacy | Every page test fails on a request to another address or one that carries payout data |
| Money | Rounding, fees larger than the payout, currencies without decimals, weekend and missing rates |
| Import | Duplicates, broken files, decimal commas, unclear dates, 10,000 rows, cells that hold HTML |
| Tax | A worked example, birth years, pension, the state tax limit |
| Recovery | Back up, clear the browser, restore, compare every row. Changed files and wrong passphrases fail safely |
| Offline | The server is switched off, and the page still opens, saves and converts |
| Accessibility | axe on every page and dialog (WCAG 2.2 AA rules), keyboard-only use, no sideways scrolling at 320 pixels |

Automatic checks find only part of the accessibility problems.

## Exchange rates

`public/rates.json` holds Riksbanken's daily rates since the end of 2025. A [scheduled job](.github/workflows/rates.yml) adds the new ones on weekdays after 16:15 Swedish time. If anything looks wrong, the job stops and the old file stays. To run it by hand:

```bash
npm run rates
```

Source: Sveriges Riksbank. The rates are indicative only, and this project has no connection to Riksbanken.

## Publishing

The site is on GitHub Pages. A [job](.github/workflows/publish.yml) publishes it after the checks pass on `main`, and after each update of the exchange rates.

To publish your own copy:

1. Fill in the name and email in [src/owner.ts](src/owner.ts). They are shown under "About and legal".
2. In the repository's settings, under Pages, choose **GitHub Actions** as the source.
3. Push to `main`.

All GitHub Pages projects of one owner share an address, so they can read each other's browser storage. Publish only pages you trust there, or give this one its own domain.

## Links to Skatteverket

Every outside link is in [src/lib/links.ts](src/lib/links.ts) or in `data/tax`. A [weekly job](.github/workflows/links.yml) opens them all and fails if a page is gone or has moved. A site that refuses automated visits is listed as "check by hand". To run it yourself:

```bash
npm run links
```

## How the privacy promise is tested

Payouts are stored in the browser's IndexedDB. The optional lock and the backup file both use AES-256-GCM, with a key made from the passphrase by PBKDF2 (SHA-256, 600,000 rounds). The browser does the encryption itself, in [src/lib/crypto.ts](src/lib/crypto.ts).

Every page test is also a privacy test. It fails if the page contacts another address, sends anything along with a request, or puts an amount, platform name or note in one. It also fails if the browser had to block an attempt.

The watcher is in [tests/page/privacy-guard.ts](tests/page/privacy-guard.ts), and [its own tests](tests/page/privacy-guard.spec.ts) leak on purpose to prove that it notices. The browser rule that blocks other addresses is in [tools/policy.ts](tools/policy.ts), and the build puts it in the page.

## Licence

[MIT](LICENSE). The fonts and Papa Parse, which reads the CSV files, have [their own licences](public/licences).
