<script lang="ts">
  import { tick, untrack } from 'svelte'
  import { isDate, localToday } from '../lib/dates.ts'
  import { emptyFields, fieldsOf, OTHER, readForm, type Fields } from '../lib/form.ts'
  import { formatDate } from '../lib/format.ts'
  import type { Log } from '../lib/log.svelte.ts'
  import type { Entry, Payout } from '../lib/payout.ts'
  import { BUYERS, buyerOf, yearOf } from '../lib/tax.ts'
  import { BUYER_NAMES } from './buyers.ts'
  import Dialog from './Dialog.svelte'
  import Field from './Field.svelte'
  import Icon from './Icon.svelte'
  import Sum from './Sum.svelte'

  type Props = { log: Log; previous?: Payout | undefined; fix?: { fields: Fields; title: string } | undefined; onsave: (entry: Entry) => Promise<void>; onclose: () => void }
  let { log, previous, fix, onsave, onclose }: Props = $props()

  const uid = $props.id()
  const today = localToday()
  const fields = $state(untrack(() => (fix?.fields ?? (previous ? fieldsOf(previous) : emptyFields(today, log.latest)))))
  let showNote = $state(untrack(() => Boolean(previous?.note || previous?.original || fix?.fields.note)))
  let tried = $state(false)
  let failed = $state(false)
  let saving = false
  let form: HTMLFormElement

  const read = $derived(readForm(fields, { rates: log.rates, today, platforms: log.platforms, previous }))
  // Mistakes are shown after the first try, so nobody is corrected while still typing.
  const errors = $derived(tried ? read.errors : {})
  const sum = $derived(read.sum)
  const noRate = $derived(sum?.rate.from === 'none' ? sum.rate.reason : null)
  const waits = $derived(noRate !== null && sum?.bankOre === undefined)
  const code = $derived(fields.currency === OTHER ? fields.otherCurrency.trim().toUpperCase() || 'unit' : fields.currency)

  const COMMON = ['USD', 'EUR', 'GBP', 'SEK']
  const currencies = $derived.by(() => {
    const open = Object.entries(log.rates?.rates ?? {}).filter(([, rates]) => rates.at(-1) !== null)
    const known = [...COMMON, ...open.map(([currency]) => currency)]
    if (fields.currency !== OTHER) known.push(fields.currency)
    return [...new Set(known)]
  })

  const asksBuyer = $derived(yearOf(log.tax, fields.date.slice(0, 4)).moms)
  const platformBuyer = $derived.by(() => {
    const buyer = buyerOf(fields.platform.trim(), log.tax.buyers)
    return buyer ? BUYER_NAMES[buyer].replace(/^./, (first) => first.toLowerCase()) : 'not sorted yet'
  })

  const noRateTitle = $derived.by(() => {
    switch (noRate) {
      case 'currency not covered':
        return `Riksbanken has no rate for ${sum!.currency}`
      case 'rates not loaded':
        return 'The exchange rates didn’t load'
      case 'too early':
        return `Rates here begin on ${formatDate(log.rates!.dates[0]!, 'long')}`
      case 'not published yet':
        return `No rate for ${formatDate(fields.date, 'long').replace(/ \d{4}$/, '')} yet`
      default:
        return `No rate for ${isDate(fields.date) ? formatDate(fields.date, 'long') : 'this day'}`
    }
  })

  async function open(field: 'ownRate' | 'bank') {
    fields[field] = ''
    await tick()
    form.querySelector<HTMLElement>(`[name=${field}]`)?.focus()
  }

  async function submit(event: SubmitEvent) {
    event.preventDefault()
    tried = true
    if (!read.entry) {
      await tick()
      form.querySelector<HTMLElement>('[aria-invalid]')?.focus()
      return
    }
    if (saving) return
    saving = true
    try {
      failed = false
      await onsave(read.entry)
    } catch {
      failed = true
    } finally {
      saving = false
    }
  }
</script>

<Dialog title={fix?.title ?? (previous ? 'Edit payout' : 'Add payout')} {onclose}>
  <form bind:this={form} onsubmit={submit} novalidate>
    <Field label="Platform" name="platform" list="{uid}-platforms" maxlength={80} bind:value={fields.platform} error={errors.platform} />
    <datalist id="{uid}-platforms">
      {#each log.platforms as platform (platform)}<option value={platform}></option>{/each}
    </datalist>

    <Field
      label="Date paid"
      name="date"
      type="date"
      max={today}
      bind:value={fields.date}
      error={errors.date}
      hint={isDate(fields.date) ? formatDate(fields.date, 'full') : ''}
    />

    <div class="amounts">
      <Field label="Earned" name="earned" inputmode="decimal" bind:value={fields.earned} error={errors.earned} />
      <Field label="Fee" name="fee" inputmode="decimal" bind:value={fields.fee} error={errors.fee} />
      <div class="currency">
        <label for="{uid}-currency">Currency</label>
        <select id="{uid}-currency" bind:value={fields.currency}>
          {#each currencies as currency (currency)}<option value={currency}>{currency}</option>{/each}
          <option value={OTHER}>Another currency</option>
        </select>
      </div>
    </div>
    {#if fields.currency === OTHER}
      <Field label="Currency code" name="otherCurrency" maxlength={3} bind:value={fields.otherCurrency} error={errors.otherCurrency} />
    {/if}

    {#if asksBuyer}
      <div class="currency">
        <label for="{uid}-buyer">Buyer for moms</label>
        <select id="{uid}-buyer" bind:value={fields.buyer}>
          <option value="">As for the platform: {platformBuyer}</option>
          {#each BUYERS as buyer (buyer)}<option value={buyer}>{BUYER_NAMES[buyer]}</option>{/each}
        </select>
      </div>
    {/if}

    <button type="button" class="more" aria-expanded={showNote} onclick={() => (showNote = !showNote)}>
      <Icon shape={showNote ? 'down' : 'right'} /> Note and where the original is saved
    </button>
    {#if showNote}
      <Field label="What it was for" name="note" maxlength={300} bind:value={fields.note} />
      <Field label="Where the original is saved" name="original" maxlength={300} bind:value={fields.original} />
    {/if}

    {#if sum || fields.ownRate !== null || fields.bank !== null}
      <div class="area">
        {#if sum}<Sum {sum} />{/if}
        {#if waits}
          <div class="problem">
            <Icon shape="problem" />
            <p><strong>{noRateTitle}</strong><br />You can save the payout now. It stays out of the totals until it has a rate.</p>
          </div>
        {/if}
        {#if code !== 'SEK'}
          {#if fields.ownRate !== null}
            <Field label="SEK for 1 {code}" name="ownRate" inputmode="decimal" bind:value={fields.ownRate} error={errors.ownRate} />
          {/if}
          {#if fields.bank !== null}
            <Field label="SEK received" name="bank" inputmode="decimal" bind:value={fields.bank} error={errors.bank} />
          {/if}
          <div class="buttons">
            {#if fields.ownRate !== null}
              <button type="button" class="button" onclick={() => (fields.ownRate = null)}>Remove typed rate</button>
            {:else if noRate}
              <button type="button" class="button" onclick={() => open('ownRate')}>Type a rate</button>
            {/if}
            {#if fields.bank === null}
              <button type="button" class="button" onclick={() => open('bank')}>Enter bank amount</button>
            {:else}
              <button type="button" class="button" onclick={() => (fields.bank = null)}>Remove bank amount</button>
            {/if}
          </div>
        {/if}
      </div>
    {/if}

    <div class="bottom">
      {#if failed}
        <p class="message" role="alert"><span><strong>This wasn’t saved</strong><br />The browser may be out of space. What you typed is still here.</span></p>
      {/if}
      <button type="submit" class="button main">{fix ? 'Use this payout' : waits ? 'Save without a rate' : previous ? 'Save changes' : 'Add payout'}</button>
      <p class="quiet small">{fix ? 'Saved when you add the import' : 'Stored on this device only'}</p>
    </div>
  </form>
</Dialog>

<style>
  form {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: 16px;
    padding: 20px;
  }

  .amounts {
    display: grid;
    grid-template-columns: 2fr 1.5fr 1.5fr;
    gap: 10px;
    align-items: start;
  }

  .currency {
    display: flex;
    flex-direction: column;
    gap: 5px;
    min-width: 0;
    font-weight: 500;
  }

  select {
    width: 100%;
    min-height: 46px;
    padding: 0 10px;
    border: 1px solid var(--border);
    border-radius: 6px;
    background: #fff;
    font-weight: 400;
  }

  .more {
    display: inline-flex;
    align-items: center;
    align-self: flex-start;
    gap: 8px;
    min-height: 44px;
    padding: 0;
    border: 0;
    background: transparent;
    font-weight: 500;
    text-align: left;
    cursor: pointer;
  }

  .area {
    display: flex;
    flex-direction: column;
    gap: 14px;
    margin: 0 -20px;
    padding: 16px 20px;
    background: var(--area);
  }

  .problem {
    display: flex;
    gap: 12px;
  }

  .bottom {
    display: flex;
    flex-direction: column;
    gap: 10px;
    margin-top: auto;
    text-align: center;
  }

  .bottom .button {
    min-height: 50px;
  }

  .message {
    text-align: left;
  }
</style>
