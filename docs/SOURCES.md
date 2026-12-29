# Sources

Checked 28 December 2026. Everything here was read from the source itself on that day.

## Exchange rates: Riksbanken

Address: `https://api.riksbank.se/swea/v1`. No key or account is needed.

| Question | Answer |
| --- | --- |
| Do USD, EUR and GBP work? | Yes: series `SEKUSDPMI`, `SEKEURPMI`, `SEKGBPPMI`. On 28 December 2026: 10.52121, 11.2335 and 13.44717 |
| How are weekends and holidays marked? | They aren't. The day is left out of the list. Asking only for such a day gives an empty answer, status 204 |
| Which weekdays had no rate in the past year? | The 13 found match Swedish bank holidays, including 24 and 31 December. `/CalendarDays/{from}/{to}` says which days are bank days |
| What unit? | SEK for 1 unit, for every currency, [since 27 November 2023](https://www.riksbank.se/en-gb/statistics/interest-rates-and-exchange-rates/retrieving-interest-rates-and-exchange-rates-via-api/faq--the-api-for-interest-rates-and-exchange-rates/). Some were per 100 before that. JPY from the days just before the change now also comes back per 1 |
| When does a new rate appear? | [About 16:15](https://www.riksbank.se/en-gb/statistics/interest-rates-and-exchange-rates/explanations--interest-rates-and-exchange-rates/frequently-asked-questions-about-exchange-rates/faq-on-new-publication-time-and-new-source-for-exchange-rates/) Swedish time each bank day |
| How many decimals? | Usually five, and final zeros are dropped. Small values can have six |
| Limits | 5 calls a minute and 1,000 a day without a key. We reached the first limit while testing: status 429, with a waiting time |
| Rules | Credit "Source: Sveriges Riksbank", say the rates are indicative, claim no partnership |

What this means for the build:

- **One call a day is enough.** `/Observations/ByGroup/130/{from}/{to}` returns every currency for a period. Asking for the last two weeks each time also fills any day that was missed.
- **"No rate" has two meanings.** A gap before the newest rate is a weekend or holiday, so the earlier rate applies. A bank day after the newest rate is "No rate yet".
- **Closed currencies must be left out.** The group also lists currencies that have ended, such as DEM and BGN, with their last rate. `/Series` marks them `seriesClosed`.
- **Rates are read as text**, before the JSON is turned into numbers.
- **Credit the rate, not the result.** Riksbanken says not to name it as the source of figures you have processed yourself. The rate is theirs; the SEK amount is our calculation.
- The rates have come from the ECB since November 2023. Riksbanken converts them to SEK.

The untouched answers are in `tests/fixtures/riksbank/`.

## Tax figures: Skatteverket

Saved in `data/tax/2026.json` and `data/tax/2027.json`.

| Figure | 2026 | 2027 |
| --- | --- | --- |
| State tax limit (skiktgräns) | 643,000 SEK | 660,300 SEK |
| State tax above the limit | 20% | 20% |
| Egenavgifter, full | 28.97% | 28.97% |
| Born in this year or later for the full rate | **1959** | **1960** |
| Standard deduction, full rate | 25% | 25% |
| Older (born 1938 or later), or full pension all year | 10.21%, deduction 10% | 10.21%, deduction 10% |
| Full sjukersättning or aktivitetsersättning, any part of the year | 10.21%, deduction 10% | 10.21%, deduction 10% |
| Born 1937 or earlier | None | None |
| Average municipal rate | 32.38% | 32.40% |

Sources: [2026 figures](https://www.skatteverket.se/privat/skatter/beloppochprocent/2026.4.1522bf3f19aea8075ba21.html), [2027 figures](https://www.skatteverket.se/privat/skatter/beloppochprocent/2027.4.259bdaed1a2157281e36c1.html), and [SCB](https://www.scb.se/hitta-statistik/statistik-efter-amne/offentlig-ekonomi/finanser-for-den-kommunala-sektorn/kommunalskatterna/pong/statistiknyhet/kommunalskatterna-2027/) for the average municipal rate.

- The worked example holds: 21,728 + 24,300 SEK on a profit of 100,000 SEK.
- The state tax limit applies after the basic deduction. The estimate leaves that deduction out, so state tax starts a little too early. That is the cautious direction.
- The estimate also leaves out the burial fee (0.293% in most places) and the church fee. These work the other way, but are small.
- The passive business rate, 24.26%, is not covered.
- The last day to declare 2026 is [3 May 2027](https://www.skatteverket.se/foretag/inkomstdeklaration/deklareraenskildnaringsverksamhet.4.133ff59513d6f9ee2ebf00.html).

The rates, limits and birth years were read again on 29 December 2026, when the tax page was built. Nothing had changed. The figure page for each year, the moms rules and the rules for people without a company are linked from the tax page.

## Paying and declaring

Read on 29 December 2026 for the page "Pay and declare".

- Yearly moms for 2026 is due [12 May 2027](https://www.skatteverket.se/foretag/inkomstdeklaration/deklareraenskildnaringsverksamhet.4.133ff59513d6f9ee2ebf00.html), or 26 February 2027 with EU trade. These dates and the one for income tax are in `data/tax/2026.json`.
- A payment must be [booked on Skatteverket's bankgiro by the due date](https://www.skatteverket.se/foretag/skatterochavdrag/skattekontobetalaochfatillbaka/inbetalningtillskattekontot.4.233f91f71260075abe8800014355.html), and paying online needs an OCR number.
- Swish is for [private persons](https://www.skatteverket.se/privat/etjansterochblanketter/allaetjanster/tjanster/skattekonto.4.731e901069429e49580001396.html), from inside the tax account.
- Skatteverket says a [tax return program](https://www.skatteverket.se/privat/deklaration/lamnaenbilagatilldeklarationen.4.515a6be615c637b9aa46366.html) makes the .sru file.
