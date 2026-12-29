<script lang="ts">
  import { tick } from 'svelte'
  import { localToday } from './lib/dates.ts'
  import { countPayouts, formatAmount, formatWhole, monthName } from './lib/format.ts'
  import { Log } from './lib/log.svelte.ts'
  import { sekOf, totalSek, type Entry, type Payout } from './lib/payout.ts'
  import { isYear, monthsToShow, periodFrom, periodTitle, shiftPeriod } from './lib/period.ts'
  import BackupPage from './parts/BackupPage.svelte'
  import BankForm from './parts/BankForm.svelte'
  import Header from './parts/Header.svelte'
  import Icon from './parts/Icon.svelte'
  import ImportPage from './parts/ImportPage.svelte'
  import LockDialogs from './parts/LockDialogs.svelte'
  import MonthTable from './parts/MonthTable.svelte'
  import PayoutForm from './parts/PayoutForm.svelte'
  import RestoreBackup from './parts/RestoreBackup.svelte'
  import SaveBackup from './parts/SaveBackup.svelte'
  import Start from './parts/Start.svelte'
  import TaxPage from './parts/TaxPage.svelte'
  import Unlock from './parts/Unlock.svelte'
  import YearTable from './parts/YearTable.svelte'

  const log = new Log()
  log.open()

  let hash = $state(location.hash)
  let platform = $state('')
  let openId = $state<string | null>(null)
  // Raw, because the browser can't save an object that Svelte is tracking.
  type Form = { kind: 'add'; button?: string } | { kind: 'edit' | 'bank'; payout: Payout } | { kind: 'backup' | 'restore' | 'lock' | 'unlock' | 'delete'; button: string }
  let form = $state.raw<Form | null>(null)
  let notice = $state.raw<{ title: string; text: string; undo?: Payout[]; undoImport?: Payout[]; backup?: true } | null>(null)

  /** From this many payouts on, a reminder stands above the table. */
  const REMIND_AT = 25
  const page = $derived(hash === '#backup' ? 'backup' : hash === '#import' ? 'import' : hash === '#tax' ? 'tax' : 'payouts')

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
    const before = page
    hash = location.hash
    await tick()
    if (page !== before) {
      notice = null
      scrollTo(0, 0)
      document.querySelector('h1')?.focus({ preventScroll: true })
    }
    // A button or link that led here may be gone. Reading then goes on from the heading.
    if (document.activeElement === document.body) document.querySelector('h1')?.focus({ preventScroll: true })
  }

  function show(payout: Payout) {
    if (platform && platform !== payout.platform) platform = ''
    const month = payout.date.slice(0, 7)
    if (month !== period || page !== 'payouts') location.hash = hash = `#${month}`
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
    const { id, number, recorded, imported } = previous
    const payout = { ...entry, id, number, recorded, ...(imported ? { imported } : {}) }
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
    const back = 'payout' in form ? `${form.kind}-${form.payout.id}` : (form.button ?? 'add')
    form = null
    await focus(back)
  }

  async function remove(payout: Payout) {
    try {
      await log.remove(payout)
      notice = { title: 'Payout deleted', text: describe(payout), undo: [payout] }
      await focus('undo')
    } catch {
      notice = notSaved('The payout wasn’t deleted')
    }
  }

  const notSaved = (title: string) => ({ title, text: 'The browser may be out of space. Save a backup now, then free some space.', backup: true as const })

  const openForm = (kind: 'backup' | 'restore' | 'lock' | 'unlock' | 'delete', button: string) => (form = { kind, button })

  /** Shows the newest month, where a restored or emptied log begins. */
  function goHome() {
    platform = ''
    openId = null
    if (location.hash) location.hash = hash = '#payouts'
  }

  async function backedUp(count: number) {
    const back = (form && 'button' in form && form.button) || 'add'
    notice = { title: count === 0 ? 'Your tax details are backed up' : count === 1 ? 'Your payout is backed up' : `${countPayouts(count)} are backed up`, text: 'You need the file and its passphrase to restore it.' }
    form = null
    await focus(back)
  }

  async function restored(count: number, lockDropped: boolean) {
    notice = { title: `${countPayouts(count)} restored`, text: lockDropped ? 'The lock is off. You can set a new passphrase under “Backup and lock”.' : 'They come from your backup.' }
    form = null
    goHome()
    await focus()
  }

  async function lockChanged() {
    const deleted = form?.kind === 'delete'
    notice = null
    form = null
    if (deleted) goHome()
    await focus(deleted ? '' : 'lock')
  }

  async function undo(payouts: Payout[]) {
    try {
      await log.put(...payouts)
      notice = null
      show(payouts[0]!)
      await focus(`row-${payouts[0]!.id}`)
    } catch {
      notice = notSaved(payouts.length === 1 ? 'The payout wasn’t brought back' : 'The payouts weren’t brought back')
    }
  }

  async function imported(payouts: Payout[]) {
    const { platform: from, imported } = payouts[0]!
    platform = ''
    // The newest month of the import, with every row closed.
    location.hash = hash = `#${payouts.reduce((last, { date }) => (date > last ? date : last), '').slice(0, 7)}`
    openId = null
    notice = { title: `${countPayouts(payouts.length)} added`, text: `From ${imported!.file}, ${from}.`, undoImport: payouts }
    scrollTo(0, 0)
    await focus('undo-import')
  }

  async function undoImport(id: string) {
    // As they are now, so that undoing the undo also brings later changes back.
    const payouts = log.payouts.filter(({ imported }) => imported?.id === id)
    try {
      await log.remove(...payouts)
      notice = { title: `${countPayouts(payouts.length)} removed`, text: `The import of ${payouts[0]?.imported?.file ?? 'the file'} is undone.`, undo: payouts }
      await focus('undo')
    } catch {
      notice = notSaved('The import wasn’t undone')
    }
  }

  function describe(payout: Payout): string {
    const ore = sekOf(payout)
    return `${payout.note || payout.platform}, ${ore === null ? 'no rate yet' : `${formatAmount(ore, 'SEK')} SEK`}.`
  }
</script>

<svelte:window onhashchange={periodChanged} />

<Header {log} {page} onbackup={() => openForm('backup', 'header-backup')} />

<main>
  <div role="status" class="notice">
    {#if notice}
      {const { title, text, undo: deleted, undoImport: added, backup } = $derived(notice)}
      <div class="message">
        <p><strong>{title}</strong><br />{text}</p>
        {#if added}<button id="undo-import" type="button" class="button" onclick={() => undoImport(added[0]!.imported!.id)}>Undo import</button>{/if}
        {#if deleted?.length}<button id="undo" type="button" class="button" onclick={() => undo(deleted)}>Undo</button>{/if}
        {#if backup}<button id="notice-backup" type="button" class="button main" onclick={() => openForm('backup', 'notice-backup')}>Save a backup</button>{/if}
      </div>
    {/if}
  </div>

  {#if log.state === 'locked'}
    <Unlock {log} onopen={() => focus()} onrestore={() => openForm('restore', 'restore')} ondelete={() => openForm('delete', 'delete')} />
  {:else if log.state === 'ready' && page === 'backup'}
    <BackupPage {log} onopen={openForm} />
  {:else if log.state === 'ready' && page === 'import'}
    <ImportPage {log} ondone={imported} onundo={undoImport} onbyhand={(button) => (form = { kind: 'add', button })} />
  {:else if log.state === 'ready' && page === 'tax'}
    <TaxPage {log} />
  {:else if log.state !== 'opening' && !log.payouts.length}
    <Start canSave={log.state === 'ready'} onadd={() => (form = { kind: 'add' })} onrestore={() => openForm('restore', 'restore')} />
  {:else if log.state === 'ready'}
    {#if log.notBackedUp >= REMIND_AT && !notice?.backup}
      <div class="message">
        <p><strong>{countPayouts(log.notBackedUp)} aren’t backed up</strong><br />If this browser’s data is cleared, they are gone.</p>
        <button id="reminder" type="button" class="button main" onclick={() => openForm('backup', 'reminder')}>Save a backup</button>
      </div>
    {/if}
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
    </div>
  {/if}
</main>

<footer>
  <div class="foot">
    <p>Stored on this device only. A free, independent tool, not connected to Skatteverket, Riksbanken or any platform.</p>
    {#if log.state === 'ready'}<a href="#backup">Backup and lock</a>{/if}
  </div>
</footer>

{#if form?.kind === 'add'}
  <PayoutForm {log} onsave={add} onclose={closeForm} />
{:else if form?.kind === 'edit'}
  {const { payout } = $derived(form)}
  <PayoutForm {log} previous={payout} onsave={(entry) => edit(payout, entry)} onclose={closeForm} />
{:else if form?.kind === 'backup'}
  <SaveBackup {log} ondone={backedUp} onclose={closeForm} />
{:else if form?.kind === 'restore'}
  <RestoreBackup {log} ondone={restored} onclose={closeForm} />
{:else if form?.kind === 'lock' || form?.kind === 'unlock' || form?.kind === 'delete'}
  <LockDialogs {log} kind={form.kind} ondone={lockChanged} onclose={closeForm} />
{:else if form?.kind === 'bank'}
  {const { payout } = $derived(form)}
  <BankForm {payout} onsave={(ore) => setBank(payout, ore)} onclose={closeForm} />
{/if}

<style>
  main,
  .foot {
    box-sizing: border-box;
    width: 100%;
    max-width: 1168px;
    margin: 0 auto;
    padding-inline: 24px;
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

  .foot {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 4px 32px;
    padding-block: 14px;
  }

  .foot p {
    padding-block: 8px;
  }

  .foot a {
    display: inline-flex;
    align-items: center;
    min-height: 44px;
  }

  @media (max-width: 720px) {
    main {
      padding-top: 24px;
    }
  }
</style>
