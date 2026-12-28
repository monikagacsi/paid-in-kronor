<script lang="ts">
  import { tick } from 'svelte'
  import { localToday } from './lib/dates.ts'
  import { formatAmount, formatWhole, monthName } from './lib/format.ts'
  import { Log } from './lib/log.svelte.ts'
  import { sekOf, totalSek, type Entry, type Payout } from './lib/payout.ts'
  import { isYear, monthsToShow, periodFrom, periodTitle, shiftPeriod } from './lib/period.ts'
  import BankForm from './parts/BankForm.svelte'
  import Icon from './parts/Icon.svelte'
  import MonthTable from './parts/MonthTable.svelte'
  import PayoutForm from './parts/PayoutForm.svelte'
  import Start from './parts/Start.svelte'
  import YearTable from './parts/YearTable.svelte'

  const log = new Log()
  log.open()

  let hash = $state(location.hash)
  let platform = $state('')
  let openId = $state<string | null>(null)
  // Raw, because the browser can't save an object that Svelte is tracking.
  let form = $state.raw<{ kind: 'add' } | { kind: 'edit' | 'bank'; payout: Payout } | null>(null)
  let notice = $state.raw<{ deleted: Payout } | { problem: string } | null>(null)

  const countPlatforms = (payouts: Payout[]) => new Set(payouts.map((payout) => payout.platform)).size
  const newest = $derived(log.payouts.reduce((last, { date }) => (date > last ? date : last), ''))
  const period = $derived(periodFrom(hash) ?? (newest || localToday()).slice(0, 7))
  const inPeriod = $derived(
    log.payouts
      .filter((payout) => payout.date.startsWith(period) && (!platform || payout.platform === platform))
      .sort((a, b) => b.date.localeCompare(a.date) || b.number - a.number),
  )
  const total = $derived(totalSek(inPeriod))
  const kept = $derived(total.feeOre ? ` ${countPlatforms(inPeriod) === 1 ? 'It' : 'They'} kept about ${formatWhole(total.feeOre)} SEK.` : '')
  const from = $derived.by(() => {
    if (platform) return platform
    const count = countPlatforms(inPeriod)
    return `${count} ${count === 1 ? 'platform' : 'platforms'}`
  })
  const totalLabel = $derived(`Total for ${isYear(period) ? period : monthName(Number(period.slice(5)))}`)

  async function focus(...ids: string[]) {
    await tick()
    const target = ids.map((id) => document.getElementById(id)).find((element) => element) ?? document.querySelector('h1')
    target?.focus()
  }

  async function periodChanged() {
    hash = location.hash
    await tick()
    // A button or link that led here may be gone. Reading then goes on from the heading.
    if (document.activeElement === document.body) document.querySelector('h1')?.focus({ preventScroll: true })
  }

  function show(payout: Payout) {
    if (platform && platform !== payout.platform) platform = ''
    const month = payout.date.slice(0, 7)
    if (month !== period) location.hash = hash = `#${month}`
    openId = payout.id
  }

  async function add(entry: Entry) {
    const payout = await log.add(entry)
    notice = null
    form = null
    show(payout)
    await focus(`row-${payout.id}`)
  }

  async function edit(previous: Payout, entry: Entry) {
    const { id, number, recorded } = previous
    const payout = { ...entry, id, number, recorded }
    const moves = !payout.date.startsWith(period)
    await log.put(payout)
    notice = null
    form = null
    show(payout)
    await focus(`${moves ? 'row' : 'edit'}-${id}`)
  }

  async function setBank(previous: Payout, bankOre: number | undefined) {
    const { bankOre: _replaced, ...payout } = previous
    await log.put(bankOre === undefined ? payout : { ...payout, bankOre })
    notice = null
    form = null
    await focus(`bank-${previous.id}`)
  }

  async function closeForm() {
    if (!form) return
    const back = form.kind === 'add' ? 'add' : `${form.kind}-${form.payout.id}`
    form = null
    await focus(back)
  }

  async function remove(payout: Payout) {
    try {
      await log.remove(payout)
      notice = { deleted: payout }
      await focus('undo')
    } catch {
      notice = { problem: 'The payout wasn’t deleted' }
    }
  }

  async function undo(payout: Payout) {
    try {
      await log.put(payout)
      notice = null
      show(payout)
      await focus(`row-${payout.id}`)
    } catch {
      notice = { problem: 'The payout wasn’t brought back' }
    }
  }

  function describe(payout: Payout): string {
    const ore = sekOf(payout)
    return `${payout.note || payout.platform}, ${ore === null ? 'no rate yet' : `${formatAmount(ore, 'SEK')} SEK`}.`
  }
</script>

<svelte:window onhashchange={periodChanged} />

<header>
  <div class="row">
    <p class="site">Paid in Kronor</p>
    <p class="small">Stored on this device only</p>
  </div>
</header>

<main>
  <div role="status" class="notice">
    {#if notice && 'deleted' in notice}
      {const { deleted } = $derived(notice)}
      <div class="message">
        <p><strong>Payout deleted</strong><br />{describe(deleted)}</p>
        <button id="undo" type="button" class="button" onclick={() => undo(deleted)}>Undo</button>
      </div>
    {:else if notice}
      <div class="message"><p><strong>{notice.problem}</strong><br />The browser may be out of space.</p></div>
    {/if}
  </div>

  {#if log.state !== 'opening' && !log.payouts.length}
    <Start canSave={log.state === 'ready'} onadd={() => (form = { kind: 'add' })} />
  {:else if log.state === 'ready'}
    <div class="between">
      <div class="period">
        <a class="arrow" href="#{shiftPeriod(period, -1)}" aria-label={periodTitle(shiftPeriod(period, -1))}><Icon shape="left" /></a>
        <h1 tabindex="-1">{periodTitle(period)}</h1>
        <a class="arrow" href="#{shiftPeriod(period, 1)}" aria-label={periodTitle(shiftPeriod(period, 1))}><Icon shape="right" /></a>
        {#if !isYear(period)}
          <button type="button" class="button" onclick={() => (location.hash = `#${period.slice(0, 4)}`)}>Whole year</button>
        {/if}
      </div>
      <button id="add" type="button" class="button main" onclick={() => (form = { kind: 'add' })}>Add payout</button>
    </div>

    <div class="between">
      <p class="lead" aria-live="polite">
        {#if inPeriod.length}
          <strong>About {formatWhole(total.ore)} SEK</strong> after fees, from {from}.{kept}
          {#if total.withoutRate}
            {total.withoutRate === 1 ? '1 payout has no rate yet and isn’t counted.' : `${total.withoutRate} payouts have no rate yet and aren’t counted.`}
          {/if}
        {:else}
          No payouts {platform ? `from ${platform} ` : ''}in {periodTitle(period)}.
        {/if}
      </p>
      <div class="filter">
        <label for="platform">Show</label>
        <select id="platform" bind:value={platform}>
          <option value="">All platforms</option>
          {#each log.platforms as name (name)}<option value={name}>{name}</option>{/each}
        </select>
      </div>
    </div>

    {#if isYear(period)}
      <YearTable months={monthsToShow(period, localToday(), inPeriod.map(({ date }) => date))} payouts={inPeriod} label={totalLabel} />
    {:else if inPeriod.length}
      <MonthTable
        payouts={inPeriod}
        total={total.ore}
        label={totalLabel}
        bind:openId
        onedit={(payout) => (form = { kind: 'edit', payout })}
        onbank={(payout) => (form = { kind: 'bank', payout })}
        ondelete={remove}
      />
    {/if}

    <div class="notes quiet small">
      <p>Rates: Sveriges Riksbank, daily mid-rate. They are indicative only and may differ from what your bank or platform used.</p>
      <p><strong>Use made-up payouts for now.</strong> This early version can’t make backups yet.</p>
    </div>
  {/if}
</main>

<footer>
  <p>Stored on this device only. A free, independent tool, not connected to Skatteverket, Riksbanken or any platform.</p>
</footer>

{#if form?.kind === 'add'}
  <PayoutForm {log} onsave={add} onclose={closeForm} />
{:else if form?.kind === 'edit'}
  {const { payout } = $derived(form)}
  <PayoutForm {log} previous={payout} onsave={(entry) => edit(payout, entry)} onclose={closeForm} />
{:else if form?.kind === 'bank'}
  {const { payout } = $derived(form)}
  <BankForm {payout} onsave={(ore) => setBank(payout, ore)} onclose={closeForm} />
{/if}

<style>
  header {
    background: var(--orange);
  }

  .row,
  main,
  footer p {
    box-sizing: border-box;
    width: 100%;
    max-width: 1168px;
    margin: 0 auto;
    padding-inline: 24px;
  }

  .row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0 28px;
    min-height: 60px;
  }

  .site {
    font: 700 22px/1.5 var(--heading);
  }

  main {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: 28px;
    padding-block: 36px 48px;
  }

  .notice:empty {
    display: none;
  }

  .between {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 12px 32px;
  }

  .period,
  .filter {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 12px;
  }

  h1 {
    min-width: 190px;
    text-align: center;
  }

  .arrow {
    display: grid;
    box-sizing: border-box;
    place-items: center;
    width: 44px;
    height: 44px;
    border: 1px solid var(--border);
    border-radius: 6px;
    color: var(--ink);
  }

  .arrow:hover {
    border-color: var(--ink);
  }

  .filter label {
    font-weight: 500;
  }

  select {
    max-width: 100%;
    min-height: 44px;
    padding: 0 10px;
    border: 1px solid var(--border);
    border-radius: 6px;
    background: #fff;
  }

  .lead {
    min-width: 0;
    overflow-wrap: anywhere;
  }

  .notes {
    display: flex;
    flex-direction: column;
    gap: 6px;
    max-width: 68ch;
  }

  footer {
    border-top: 1px solid var(--line);
    color: var(--quiet);
    font-size: 15px;
  }

  footer p {
    padding-block: 22px;
  }

  @media (max-width: 720px) {
    main {
      padding-top: 24px;
    }
  }
</style>
