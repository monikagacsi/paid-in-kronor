<script lang="ts">
  import { tick, untrack } from 'svelte'
  import { saveFile } from '../lib/download.ts'
  import { exportName, payoutsCsv, type CsvStyle } from '../lib/export.ts'
  import { countPayouts, formatAmount } from '../lib/format.ts'
  import type { Log } from '../lib/log.svelte.ts'
  import { totalSek } from '../lib/payout.ts'
  import { isYear, periodTitle } from '../lib/period.ts'
  import { yearOf } from '../lib/tax.ts'
  import Dialog from './Dialog.svelte'

  type Props = {
    log: Log
    what: 'csv' | 'pdf' | 'books'
    period: string
    platform: string
    /** Years to choose from, when the export doesn't start from a month or year on the screen. */
    years: string[]
    style: CsvStyle
    onsaved: (name: string) => void
    onprint: (period: string) => void
    onclose: () => void
  }
  let { log, what, period: from, platform, years, style = $bindable(), onsaved, onprint, onclose }: Props = $props()

  const uid = $props.id()
  let period = $state(untrack(() => from))
  let button: HTMLButtonElement

  const payouts = $derived(log.payouts.filter(({ date, platform: name }) => date.startsWith(period) && (!platform || name === platform)))
  const total = $derived(totalSek(payouts))
  const answers = $derived(yearOf(log.tax, period.slice(0, 4)))
  const costs = $derived(isYear(period) ? answers.costs.reduce((sum, { ore }) => sum + ore, 0) : 0)

  // The print window has nothing to fill in, so begin at its button.
  $effect(() => {
    if (what === 'pdf' && years.length < 2) tick().then(() => button.focus())
  })

  function submit(event: SubmitEvent) {
    event.preventDefault()
    if (what === 'pdf') return onprint(period)
    const name = `${exportName(period, platform)}.csv`
    saveFile(name, payoutsCsv(payouts, { style, buyers: answers.moms ? log.tax.buyers : null }), 'text/csv')
    onsaved(name)
  }
</script>

<Dialog title="Export {periodTitle(period)}{what === 'books' ? ' for a bookkeeper' : ''}" {onclose}>
  <form onsubmit={submit} class="dialog-form">
    {#if years.length > 1}
      <div class="year">
        <label for="{uid}-year">Year</label>
        <select id="{uid}-year" bind:value={period}>{#each years as year (year)}<option value={year}>{year}</option>{/each}</select>
      </div>
    {/if}
    <p>
      <strong>{countPayouts(payouts.length)}{platform ? ` from ${platform}` : ''}, {formatAmount(total.ore, 'SEK')} SEK after fees.</strong>
      {#if total.withoutRate}{total.withoutRate} {total.withoutRate === 1 ? 'has no rate yet, so its SEK is empty.' : 'have no rate yet, so their SEK is empty.'}{/if}
    </p>
    {#if what === 'books'}
      <p>Send it together with the platforms’ own files, in the format you got them.</p>
    {/if}
    {#if what !== 'pdf' && costs}
      <p>Your other costs, {formatAmount(costs, 'SEK')} SEK, aren’t in the file.</p>
    {/if}
    {#if what === 'pdf'}
      <p>Your browser’s print window opens. Choose “Save as PDF” there, or print on paper.</p>
    {:else}
      <fieldset>
        <legend>How should numbers look?</legend>
        <label class="check"><input type="radio" name="style" value="comma" bind:group={style} /><span>1234,50 <span class="quiet">for a Swedish or other European Excel or Numbers</span></span></label>
        <label class="check"><input type="radio" name="style" value="point" bind:group={style} /><span>1234.50 <span class="quiet">for an English one</span></span></label>
      </fieldset>
    {/if}
    <p class="quiet">This report helps you keep track. It doesn’t replace your bookkeeping or your original documents, which you may need to keep for seven years.</p>
    <button bind:this={button} type="submit" class="button main big">{what === 'pdf' ? 'Open the print window' : 'Save the CSV'}</button>
  </form>
</Dialog>

<style>
  .year {
    display: flex;
    flex-direction: column;
    gap: 5px;
  }

  .year label,
  legend {
    font-weight: 500;
  }

  select {
    min-height: 46px;
    padding: 0 10px;
    border: 1px solid var(--border);
    border-radius: 6px;
    background: #fff;
  }

  fieldset {
    min-width: 0;
    margin: 0;
    padding: 0;
    border: 0;
  }

  legend {
    padding: 0;
  }

  .check input {
    flex: none;
  }
</style>
