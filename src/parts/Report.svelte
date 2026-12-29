<script lang="ts">
  import { localToday } from '../lib/dates.ts'
  import { byDate } from '../lib/export.ts'
  import { countPayouts, formatAmount, formatDate, monthName } from '../lib/format.ts'
  import { sekOf, totalSek, type Payout } from '../lib/payout.ts'
  import { isYear, periodTitle } from '../lib/period.ts'

  // Only for paper and PDF: the screen never shows it.
  let { payouts, period, platform }: { payouts: Payout[]; period: string; platform: string } = $props()

  const rows = $derived(byDate(payouts))
  const total = $derived(totalSek(payouts))
  const months = $derived(
    [...new Set(rows.map(({ date }) => date.slice(0, 7)))].map((month) => {
      const paid = rows.filter(({ date }) => date.startsWith(month))
      return { month, count: paid.length, ...totalSek(paid) }
    }),
  )

  function rateFrom({ rate, bankOre }: Payout): string {
    if (bankOre !== undefined) return 'Your bank'
    if (rate.from === 'riksbanken') return `Riksbanken, ${formatDate(rate.date, 'long')}`
    return { user: 'Entered by you', sek: 'Paid in SEK', none: 'No rate yet' }[rate.from]
  }
</script>

<div class="report">
  <h1>Payouts in {periodTitle(period)}{platform ? ` from ${platform}` : ''}</h1>
  <p>Made with Paid in Kronor on {formatDate(localToday(), 'long')}. {countPayouts(payouts.length)}, {formatAmount(total.ore, 'SEK')} SEK after {formatAmount(total.feeOre, 'SEK')} SEK in platform fees.</p>
  {#if total.withoutRate}
    <p><strong>{total.withoutRate === 1 ? '1 payout has no rate yet and isn’t counted.' : `${total.withoutRate} payouts have no rate yet and aren’t counted.`}</strong></p>
  {/if}

  {#if isYear(period)}
    <table class="months">
      <thead><tr><th scope="col">Month</th><th scope="col" class="number">Payouts</th><th scope="col" class="number">Fees, SEK</th><th scope="col" class="number">SEK after fees</th></tr></thead>
      <tbody>
        {#each months as { month, count, feeOre, ore } (month)}
          <tr><th scope="row">{monthName(Number(month.slice(5)))}</th><td class="number">{count}</td><td class="number">{formatAmount(feeOre, 'SEK')}</td><td class="number">{formatAmount(ore, 'SEK')}</td></tr>
        {/each}
        <tr class="total"><th scope="row">Total</th><td class="number">{payouts.length}</td><td class="number">{formatAmount(total.feeOre, 'SEK')}</td><td class="number">{formatAmount(total.ore, 'SEK')}</td></tr>
      </tbody>
    </table>
  {/if}

  <table>
    <thead>
      <tr>
        <th scope="col">No.</th><th scope="col">Paid</th><th scope="col">Paid by, and what for</th><th scope="col" class="number">Earned</th><th scope="col" class="number">Fee</th>
        <th scope="col" class="number">Rate</th><th scope="col">Rate from</th><th scope="col" class="number">SEK</th>
      </tr>
    </thead>
    <tbody>
      {#each rows as payout (payout.id)}
        {const ore = $derived(sekOf(payout))}
        <tr>
          <td>{payout.number}</td>
          <td class="date">{payout.date}</td>
          <td class="what">
            <strong>{payout.platform}</strong>{#if payout.note}<br />{payout.note}{/if}
            {#if payout.original}<br />Original: {payout.original}{/if}
            <br />Entered {formatDate(payout.recorded, 'long')}
          </td>
          <td class="number">{formatAmount(payout.earned, payout.currency)} {payout.currency}</td>
          <td class="number">{formatAmount(payout.fee, payout.currency)}</td>
          <td class="number">{payout.bankOre === undefined && 'rate' in payout.rate ? payout.rate.rate : '–'}</td>
          <td>{rateFrom(payout)}</td>
          <td class="number">{ore === null ? '–' : formatAmount(ore, 'SEK')}</td>
        </tr>
      {/each}
      <tr class="total"><th scope="row" colspan="7">Total</th><td class="number">{formatAmount(total.ore, 'SEK')}</td></tr>
    </tbody>
  </table>

  <p>Rates: Sveriges Riksbank, daily mid-rate. They are indicative only and may differ from what your bank or platform used. The SEK amounts are calculated by Paid in Kronor.</p>
  <p>This report helps you keep track. It doesn’t replace your bookkeeping or your original documents, which you may need to keep for seven years.</p>
</div>

<style>
  .report {
    font-size: 8.5pt;
    line-height: 1.4;
  }

  h1 {
    margin-bottom: 4pt;
    font-size: 18pt;
  }

  p {
    margin-bottom: 6pt;
  }

  table {
    width: 100%;
    margin: 10pt 0 14pt;
    border-collapse: collapse;
  }

  .months {
    max-width: 320pt;
  }

  tr {
    break-inside: avoid;
  }

  th,
  td {
    padding: 4pt 5pt;
    border-bottom: 0.5pt solid #8d8070;
    text-align: left;
    vertical-align: baseline;
    font-weight: 400;
  }

  th:first-child,
  td:first-child {
    padding-left: 0;
  }

  th:last-child,
  td:last-child {
    padding-right: 0;
  }

  thead th {
    border-bottom: 1pt solid;
    font-weight: 600;
    white-space: nowrap;
  }

  .number {
    text-align: right;
  }

  .date {
    white-space: nowrap;
  }

  .what {
    overflow-wrap: anywhere;
  }

  .total > * {
    border-top: 1pt solid;
    border-bottom: 0;
    font-weight: 600;
  }
</style>
