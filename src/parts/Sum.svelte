<script lang="ts">
  import { formatAmount, formatDate } from '../lib/format.ts'
  import { convertToOre } from '../lib/money.ts'
  import type { Sum } from '../lib/payout.ts'

  // The conversion, written out like a sum on paper.
  let { sum }: { sum: Sum } = $props()

  const { currency, earned, fee, rate, bankOre } = $derived(sum)
  const converted = $derived('rate' in rate ? convertToOre(earned - fee, currency, rate.rate) : null)
</script>

{#snippet line(amount: string, unit: string, what: string, kind = '')}
  <span class={['number', kind]}>{amount}</span>
  <span class={{ total: kind.includes('total') }}>{unit}</span>
  <span class="quiet">{what}</span>
{/snippet}

<div class="sum" role="group" aria-label="How it adds up">
  {@render line(formatAmount(earned, currency), currency, 'Earned')}
  {#if fee}
    {@render line(`− ${formatAmount(fee, currency)}`, currency, 'Platform fee')}
    {@render line(formatAmount(earned - fee, currency), currency, 'Left for you', currency === 'SEK' && bankOre === undefined ? 'ruled total' : 'ruled')}
  {/if}
  {#if 'rate' in rate}
    {@render line(`× ${rate.rate}`, '', rate.from === 'user' ? 'Entered by you' : `Riksbanken mid-rate, ${formatDate(rate.date, 'long')}`)}
  {/if}
  {#if converted !== null}
    {#if bankOre === undefined}
      {@render line(formatAmount(converted, 'SEK'), 'SEK', '', 'ruled total')}
    {:else}
      {@render line(formatAmount(converted, 'SEK'), 'SEK', 'By the rate, not used', 'ruled')}
    {/if}
  {/if}
  {#if bankOre !== undefined}
    {@render line(formatAmount(bankOre, 'SEK'), 'SEK', 'From your bank', 'total')}
  {/if}
</div>

<style>
  .sum {
    display: grid;
    grid-template-columns: auto auto minmax(0, 1fr);
    column-gap: 12px;
    align-items: baseline;
  }

  .sum > span {
    padding: 4px 0;
  }

  .sum > .ruled {
    border-top: 1px solid var(--ink);
  }

  .sum > .total {
    font-size: 20px;
    font-weight: 600;
  }
</style>
