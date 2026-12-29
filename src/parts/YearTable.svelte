<script lang="ts">
  import { formatAmount, monthName } from '../lib/format.ts'
  import { totalSek, type Payout } from '../lib/payout.ts'

  let { months, payouts, name, label }: { months: string[]; payouts: Payout[]; name: string; label: string } = $props()

  const rows = $derived(
    months.map((month) => {
      const paid = payouts.filter((payout) => payout.date.startsWith(month))
      return { month, count: paid.length, ...totalSek(paid) }
    }),
  )
  const total = $derived(totalSek(payouts))
</script>

{#snippet counted(count: number, withoutRate: number)}
  {count}{#if withoutRate}<span class="quiet">, {withoutRate} without a rate</span>{/if}
{/snippet}

<table class="table" role="table" aria-label={name}>
  <thead role="rowgroup">
    <tr role="row">
      <th role="columnheader" scope="col">Month</th>
      <th role="columnheader" scope="col">Payouts</th>
      <th role="columnheader" scope="col" class="number">Fees, SEK</th>
      <th role="columnheader" scope="col" class="number">SEK</th>
    </tr>
  </thead>
  <tbody role="rowgroup">
    {#each rows as { month, count, ore, feeOre, withoutRate } (month)}
      <tr role="row">
        <th role="rowheader" scope="row" class="month"><a href="#{month}">{monthName(Number(month.slice(5)))}</a></th>
        <td role="cell" class="count">{@render counted(count, withoutRate)}<span class="phone">&nbsp;{count === 1 ? 'payout' : 'payouts'}</span></td>
        <td role="cell" class="number fees"><span class="phone quiet">Fees&nbsp;</span>{count ? formatAmount(feeOre, 'SEK') : '–'}</td>
        <td role="cell" class="number sek">{count ? formatAmount(ore, 'SEK') : '–'}</td>
      </tr>
    {/each}
  </tbody>
  <tfoot role="rowgroup">
    <tr role="row">
      <th role="rowheader" scope="row" class="month">{label}</th>
      <td role="cell" class="count">{@render counted(payouts.length, total.withoutRate)}<span class="phone">&nbsp;{payouts.length === 1 ? 'payout' : 'payouts'}</span></td>
      <td role="cell" class="number fees"><span class="phone quiet">Fees&nbsp;</span>{formatAmount(total.feeOre, 'SEK')}</td>
      <td role="cell" class="number sek">{formatAmount(total.ore, 'SEK')}</td>
    </tr>
  </tfoot>
</table>

<style>
  .month a {
    display: inline-flex;
    align-items: center;
    min-height: 44px;
    margin: -10px 0;
  }

  .sek {
    font-weight: 600;
  }

  @media (max-width: 720px) {
    .month {
      grid-area: 1 / 1;
    }

    .sek {
      grid-area: 1 / 2;
    }

    .count {
      grid-area: 2 / 1;
    }

    .fees {
      grid-area: 2 / 2;
    }

    .phone {
      display: inline;
    }
  }
</style>
