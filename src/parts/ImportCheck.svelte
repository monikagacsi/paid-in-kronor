<script lang="ts">
  import { tick, untrack } from 'svelte'
  import { allCurrencies, type DateOrder } from '../lib/file-values.ts'
  import type { Table } from '../lib/csv.ts'
  import { localToday } from '../lib/dates.ts'
  import { emptyFields, OTHER, type Fields } from '../lib/form.ts'
  import { countPayouts, formatAmount, formatDate, plainAmount } from '../lib/format.ts'
  import { checkImport, columnsFrom, guessColumns, PARTS, setupFrom, type CheckedRow, type Columns, type Part, type RowProblem } from '../lib/import.ts'
  import type { Log } from '../lib/log.svelte.ts'
  import type { Entry, Payout } from '../lib/payout.ts'
  import Icon from './Icon.svelte'
  import PayoutForm from './PayoutForm.svelte'
  import Problem from './Problem.svelte'

  type Props = { log: Log; file: { name: string; table: Table }; platform: string; ondone: (payouts: Payout[]) => void; oncancel: () => void }
  let { log, file, platform, ondone, oncancel }: Props = $props()

  const uid = $props.id()
  const { table } = untrack(() => file)
  const setup = untrack(() => (Object.hasOwn(log.setups, platform) ? log.setups[platform] : undefined))
  const known = setup ? columnsFrom(setup, table.headers) : null

  let columns = $state.raw<Columns>(known ?? guessColumns(table))
  let dateOrder = $state<DateOrder | undefined>(setup?.dateOrder)
  let currencies = $state.raw<Record<string, string>>(known ? setup!.currencies : {})
  let fixed = $state.raw<Record<number, Entry>>({})
  /** Answers about likely duplicates, by line. */
  let choices = $state.raw<Record<number, 'add' | 'skip'>>({})
  let leftOut = $state.raw<ReadonlySet<number>>(new Set())
  let oneByOne = $state.raw<ReadonlySet<string>>(new Set())
  let choosingFor = $state<string | null>(null)
  let otherCurrency = $state('EUR')
  let draft = $state<Record<Part, string>>()
  let fixing = $state.raw<CheckedRow | null>(null)
  let shown = $state(4)
  let saving = $state(false)
  let failed = $state(false)

  const missing = $derived(columns.date === null || columns.earned === null)
  const editing = $derived(draft !== undefined || missing)
  const check = $derived(
    checkImport({ table, columns, platform, answers: { dateOrder, currencies, fixed }, payouts: log.payouts, rates: log.rates, today: localToday() }),
  )
  const total = table.rows.length
  const toAdd = $derived(check.rows.filter((row) => row.entry && (!row.duplicate || choices[row.line] === 'add')))
  const withoutRate = $derived(toAdd.filter(({ entry }) => entry!.rate.from === 'none').length)

  const tooEarly = $derived(toAdd.some(({ entry }) => entry!.rate.from === 'none' && entry!.rate.reason === 'too early'))

  const undecided = $derived(check.rows.filter((row) => row.entry && row.duplicate && !choices[row.line]))
  const duplicates = $derived(
    (['import', 'hand', 'file'] as const).flatMap((kind) => {
      const rows = undecided.filter(({ duplicate }) => duplicate === kind)
      // A few are asked one by one. Many can be answered together.
      if (rows.length <= 3 || oneByOne.has(kind)) return rows.slice(0, 20).map((row) => ({ kind, rows: [row] }))
      return [{ kind, rows }]
    }),
  )
  const problems = $derived.by(() => {
    const kinds = new Map<RowProblem, CheckedRow[]>()
    for (const row of check.rows) {
      if (!row.problem || leftOut.has(row.line)) continue
      const rows = kinds.get(row.problem)
      if (rows) rows.push(row)
      else kinds.set(row.problem, [row])
    }
    return [...kinds]
  })
  const questions = $derived((check.dateSample ? 1 : 0) + check.currencies.length + duplicates.length + problems.length)
  const unanswered = $derived(check.rows.filter((row) => (!row.entry && !leftOut.has(row.line)) || (row.duplicate && !choices[row.line])).length)

  const WORDS = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten']
  const inWords = (count: number) => WORDS[count] ?? count.toLocaleString('en')
  const dayMonth = (date: string) => formatDate(date, 'long').replace(/ \d{4}$/, '')

  const suggested = $derived.by(() => {
    const counts = new Map<string, number>()
    for (const { entry } of check.rows) if (entry) counts.set(entry.currency, (counts.get(entry.currency) ?? 0) + 1)
    const inFile = [...counts].sort((a, b) => b[1] - a[1])[0]?.[0]
    return inFile ?? log.payouts.findLast((payout) => payout.platform === platform)?.currency ?? 'USD'
  })
  const currencyList = $derived([...new Set(['USD', 'EUR', 'GBP', 'SEK', ...Object.keys(log.rates?.rates ?? {}), ...allCurrencies()])])

  /** "3 February, Business card, 40.00 USD" */
  function describe(row: CheckedRow): string {
    const amount = row.earned === null ? '' : `${formatAmount(row.earned, row.entry?.currency ?? 'USD')}${row.entry ? ` ${row.entry.currency}` : ''}`
    return [row.date && dayMonth(row.date), row.note, amount].filter(Boolean).join(', ')
  }

  const DUPLICATE = {
    import: ['It came in with an earlier import.', 'They came in with an earlier import.'],
    hand: ['You added the same amount by hand.', 'You added the same amounts by hand.'],
    file: ['The file has this line twice.', 'The file has these lines more than once.'],
  }
  const PROBLEM: Record<RowProblem, [what: string, help?: string]> = {
    'too wide': ['more cells than the table has columns', 'An amount with a comma may have been split in two.'],
    'no date': ['no date'],
    date: ['a date we can’t read'],
    future: ['a date in the future'],
    amount: ['no amount we can read'],
    negative: ['a negative amount', 'That can be a refund or a withdrawal instead of a payout.'],
    fee: ['a fee we can’t read'],
  }
  const LABELS: Record<Part, string> = { date: 'Date paid', note: 'What it was for', earned: 'Earned', fee: 'Fee', currency: 'Currency' }

  const header = (part: Part) => (columns[part] === null ? null : table.headers[columns[part]]!)
  const example = (index: string) => (index === '' ? '' : (table.rows.find(({ cells }) => cells[Number(index)])?.cells[Number(index)] ?? ''))

  /** After an answer its button is gone, so go to the next question, or on to what will be added. */
  async function next() {
    await tick()
    const target = document.querySelector<HTMLElement>('.questions button, .questions select') ?? document.getElementById(`${uid}-table`) ?? document.querySelector('h1')
    target?.focus()
  }

  function choose(rows: CheckedRow[], choice: 'add' | 'skip') {
    choices = { ...choices, ...Object.fromEntries(rows.map(({ line }) => [line, choice])) }
    next()
  }

  function setCurrency(says: string, currency: string) {
    currencies = { ...currencies, [says]: currency }
    choosingFor = null
    next()
  }

  const toDraft = (from: Columns) => Object.fromEntries(PARTS.map((part) => [part, from[part] === null ? '' : String(from[part])])) as Record<Part, string>
  if (untrack(() => missing)) draft = toDraft(untrack(() => columns))

  async function editColumns() {
    draft = toDraft(columns)
    await tick()
    document.getElementById(`${uid}-date`)?.focus()
  }

  async function useColumns(event: SubmitEvent) {
    event.preventDefault()
    const before = columns
    columns = Object.fromEntries(PARTS.map((part) => [part, draft![part] === '' ? null : Number(draft![part])])) as Columns
    if (missing) {
      document.getElementById(`${uid}-${columns.date === null ? 'date' : 'earned'}`)?.focus()
      return
    }
    // Answers belong to what the old columns said.
    if (columns.currency !== before.currency || columns.earned !== before.earned) currencies = {}
    choices = {}
    leftOut = new Set()
    draft = undefined
    await next()
  }

  const question = $derived.by(() => {
    if (columns.date === null) return 'Which column is the date you were paid?'
    if (columns.earned === null) return 'Which column is what you earned?'
    return 'Which columns should we use?'
  })

  function fieldsOfRow(row: CheckedRow): Fields {
    const cell = (part: Part) => (columns[part] === null ? '' : (row.cells[columns[part]] ?? ''))
    const code = cell('currency').toUpperCase()
    const known = currencyList.includes(code) ? code : suggested
    const inForm = ['USD', 'EUR', 'GBP', 'SEK', ...Object.keys(log.rates?.rates ?? {})].includes(known)
    return {
      ...emptyFields('', undefined),
      platform,
      date: row.date ?? '',
      earned: row.earned === null ? cell('earned') : plainAmount(Math.abs(row.earned), known),
      fee: cell('fee').replace(/^[-−]/, ''),
      currency: inForm ? known : OTHER,
      otherCurrency: inForm ? '' : known,
      note: row.note,
    }
  }

  async function closeFix() {
    const line = fixing?.line
    fixing = null
    await tick()
    document.getElementById(`${uid}-fix-${line}`)?.focus()
  }

  async function add() {
    if (saving) return
    saving = true
    failed = false
    const imported = { id: crypto.randomUUID(), file: file.name }
    // Oldest first, so the running numbers follow the dates.
    const entries = toAdd.map(({ entry }) => ({ ...entry!, imported })).sort((a, b) => a.date.localeCompare(b.date))
    try {
      const saved = await log.addImport(entries, platform, setupFrom(table, columns, check, currencies))
      ondone(saved)
    } catch {
      failed = true
    } finally {
      saving = false
    }
  }
</script>

{#snippet ask(title: string, text: string, buttons: import('svelte').Snippet)}
  <li>
    <p><strong>{title}</strong><br />{text}</p>
    <div class="buttons">{@render buttons()}</div>
  </li>
{/snippet}

<div class="top">
  <h1 tabindex="-1">{known ? 'Check the payouts' : 'Check your first file'} from {platform}</h1>
  <p class="lead">
    We found {countPayouts(total)} in {file.name}.
    {#if !known}Next time, files from this platform skip the column check.{/if}
  </p>
</div>

{#if editing && draft}
  <form class="editor" onsubmit={useColumns} novalidate>
    <h2>{question}</h2>
    {#each PARTS as part (part)}
      <div class="field">
        <label for="{uid}-{part}">{LABELS[part]}</label>
        <select id="{uid}-{part}" bind:value={draft[part]} aria-describedby="{uid}-{part}-example">
          <option value="">{part === 'date' || part === 'earned' ? 'Choose a column' : 'Not in the file'}</option>
          {#each table.headers as name, i (i)}<option value={String(i)}>{name}</option>{/each}
        </select>
        <span id="{uid}-{part}-example" class="quiet small">{example(draft[part]) && `Such as “${example(draft[part]).slice(0, 60)}”`}</span>
      </div>
    {/each}
    <div class="buttons">
      <button type="submit" class="button main">Use these columns</button>
      <button type="button" class="button" onclick={missing ? oncancel : () => ((draft = undefined), next())}>Cancel</button>
    </div>
  </form>
{:else}
  {#if questions}
    <section class="questions">
      <h2>{inWords(questions)} {questions === 1 ? 'needs' : 'need'} an answer</h2>
      <ul>
        {#if check.dateSample}
          {const { text, dmy, mdy } = $derived(check.dateSample)}
          {#snippet buttons()}
            <button type="button" class="button" onclick={() => ((dateOrder = 'dmy'), next())}>{dayMonth(dmy)}</button>
            <button type="button" class="button" onclick={() => ((dateOrder = 'mdy'), next())}>{dayMonth(mdy)}</button>
          {/snippet}
          {@render ask(`Is ${text} ${dayMonth(dmy)} or ${dayMonth(mdy)}?`, 'The answer is used for every date in the file.', buttons)}
        {/if}

        {#each check.currencies as { says, lines } (says)}
          {const first = $derived(check.rows.find(({ line }) => line === lines[0])!)}
          {const why = $derived(says ? `The file says “${says}”.` : 'The file leaves the currency empty.')}
          {#snippet buttons()}
            {#if choosingFor === says}
              <span class="inline">
                <label for="{uid}-other">Currency</label>
                <select id="{uid}-other" bind:value={otherCurrency}>{#each currencyList as code (code)}<option value={code}>{code}</option>{/each}</select>
              </span>
              <button type="button" class="button" onclick={() => setCurrency(says, otherCurrency)}>Use this currency</button>
            {:else}
              <button type="button" class="button" onclick={() => setCurrency(says, suggested)}>{suggested}</button>
              <button type="button" class="button" onclick={() => ((choosingFor = says), next())}>Another currency</button>
            {/if}
          {/snippet}
          {@render ask(
            lines.length === 1 ? 'Which currency is this?' : `Which currency are these ${lines.length.toLocaleString('en')} in?`,
            lines.length === 1 ? `${describe(first)}. ${why}` : `${why} The first is ${describe(first)}.`,
            buttons,
          )}
        {/each}

        {#each duplicates as { kind, rows } (`${kind}-${rows[0]!.line}`)}
          {const count = $derived(rows.length.toLocaleString('en'))}
          {#snippet buttons()}
            <button type="button" class="button" onclick={() => choose(rows, 'skip')}>Skip {rows.length === 1 ? 'it' : `all ${count}`}</button>
            <button type="button" class="button" onclick={() => choose(rows, 'add')}>Add {rows.length === 1 ? 'it' : `all ${count}`} anyway</button>
            {#if rows.length > 1}<button type="button" class="button" onclick={() => ((oneByOne = new Set([...oneByOne, kind])), next())}>One by one</button>{/if}
          {/snippet}
          {@render ask(
            rows.length === 1 ? (kind === 'file' ? 'Is this one payout or two?' : 'Is this one already in your log?') : kind === 'file' ? `Are these ${count} extra lines real payouts?` : `Are these ${count} already in your log?`,
            rows.length === 1 ? `${describe(rows[0]!)}. ${DUPLICATE[kind][0]}` : `${DUPLICATE[kind][1]} The first is ${describe(rows[0]!)}.`,
            buttons,
          )}
        {/each}

        {#each problems as [kind, rows] (kind)}
          <li>
            <div class="rows">
              <p><strong>{rows.length.toLocaleString('en')} of {total.toLocaleString('en')} rows {rows.length === 1 ? 'has' : 'have'} {PROBLEM[kind][0]}</strong><br />{PROBLEM[kind][1] ?? ''} Fix {rows.length === 1 ? 'it' : 'them'} here, or leave {rows.length === 1 ? 'it' : 'them'} out.</p>
              {#each rows.slice(0, 5) as row (row.line)}
                <div class="bad">
                  <p>Row {row.line}: {row.cells.filter(Boolean).join(', ').slice(0, 160)}</p>
                  <button id="{uid}-fix-{row.line}" type="button" class="button" onclick={() => (fixing = row)}>Fix row {row.line}</button>
                </div>
              {/each}
              {#if rows.length > 5}<p class="quiet">And {(rows.length - 5).toLocaleString('en')} more.</p>{/if}
            </div>
            <div class="buttons">
              <button type="button" class="button" onclick={() => ((leftOut = new Set([...leftOut, ...rows.map(({ line }) => line)])), next())}>Leave {rows.length === 1 ? 'it' : 'them'} out</button>
            </div>
          </li>
        {/each}
      </ul>
    </section>
  {/if}

  <section>
    <div class="between">
      <h2 id="{uid}-table" tabindex="-1">{known ? 'Payouts to add' : 'Did we read the columns correctly?'}</h2>
      <button type="button" class="button" onclick={editColumns}>Change a column</button>
    </div>
    {#if !known && columns.fee === null}
      <p>We found no fee{columns.earned !== null && /net/i.test(header('earned')!) ? ', because the amount is already without it' : ''}. If the file has one, choose “Change a column”.</p>
    {/if}
    {#if toAdd.length}
      {#snippet from(part: Part)}{#if header(part) !== null}<span class="quiet">from “{header(part)}”</span>{:else}<span class="quiet">not in the file</span>{/if}{/snippet}
      {#snippet label(part: Part, text: string)}<span class="phone quiet">{text}{header(part) === null ? '' : `, from “${header(part)}”`}</span>{/snippet}
      <table class="table" role="table" aria-label="Payouts in the file">
        <thead role="rowgroup">
          <tr role="row">
            <th role="columnheader" scope="col"><strong>Date paid</strong><br />{@render from('date')}</th>
            <th role="columnheader" scope="col"><strong>What it was for</strong><br />{@render from('note')}</th>
            <th role="columnheader" scope="col" class="number"><strong>Earned</strong><br />{@render from('earned')}</th>
            <th role="columnheader" scope="col" class="number"><strong>Fee</strong><br />{@render from('fee')}</th>
          </tr>
        </thead>
        <tbody role="rowgroup">
          {#each toAdd.slice(0, shown) as { line, entry } (line)}
            <tr role="row">
              <td role="cell">{@render label('date', 'Date paid')}<span>{formatDate(entry!.date, 'short')} {entry!.date.slice(0, 4)}</span></td>
              <th role="rowheader" scope="row">{@render label('note', 'For')}<span>{entry!.note || '–'}</span></th>
              <td role="cell" class="number">{@render label('earned', 'Earned')}<span>{formatAmount(entry!.earned, entry!.currency)} {entry!.currency}</span></td>
              <td role="cell" class="number">{@render label('fee', 'Fee')}<span>{formatAmount(entry!.fee, entry!.currency)}</span></td>
            </tr>
          {/each}
        </tbody>
      </table>
      {#if toAdd.length > shown}
        {const rest = $derived(toAdd.length - shown)}
        <p><button type="button" class="link" onclick={() => (shown += 100)}>{rest > 100 ? 'Show 100 more' : `Show the other ${rest}`}</button></p>
      {/if}
    {:else}
      <p>{unanswered ? 'Answer the questions above first.' : 'There is nothing to add.'}</p>
    {/if}
    {#if withoutRate}
      <p class="rate"><Icon shape="problem" /><span>{withoutRate.toLocaleString('en')} of these {withoutRate === 1 ? 'has' : 'have'} no rate yet and {withoutRate === 1 ? 'stays' : 'stay'} out of the totals until {withoutRate === 1 ? 'it has' : 'they have'} one. {#if tooEarly}Rates here begin on {formatDate(log.rates!.dates[0]!, 'long')}, so earlier payouts need a rate you type yourself.{/if}</span></p>
    {/if}
  </section>

  {#if failed}<Problem title="The payouts weren’t added">Nothing was added. The browser may be out of space.</Problem>{/if}
  <div class="buttons end">
    {#if toAdd.length}<button type="button" class="button main" onclick={add}>{saving ? 'One moment…' : `Add ${countPayouts(toAdd.length)}`}</button>{/if}
    <button type="button" class="button" onclick={oncancel}>Cancel</button>
    <p class="quiet">
      {#if unanswered}The {unanswered === 1 ? 'unanswered one' : `${inWords(unanswered).toString().toLowerCase()} unanswered ones`} won’t be added.{/if}
      {#if toAdd.length}You can undo the import.{/if}
    </p>
  </div>
{/if}

{#if fixing}
  {const row = $derived(fixing)}
  <PayoutForm
    {log}
    fix={{ fields: fieldsOfRow(row), title: `Fix row ${row.line}` }}
    onsave={async (entry) => {
      fixed = { ...fixed, [row.line]: entry }
      fixing = null
      await next()
    }}
    onclose={closeFix}
  />
{/if}

<style>
  .top,
  section,
  .editor {
    display: flex;
    flex-direction: column;
    gap: 8px;
    min-width: 0;
    overflow-wrap: anywhere;
  }

  .top h1 {
    max-width: 24em;
  }

  h2:focus {
    outline: none;
  }

  ul {
    margin: 0;
    padding: 0;
    border-top: 2px solid var(--ink);
    background: var(--area);
    list-style: none;
  }

  li {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 12px 24px;
    padding: 16px;
    border-bottom: 1px solid var(--line);
  }

  li > p,
  .rows {
    flex: 1 1 320px;
    min-width: 0;
  }

  .bad {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px 16px;
    margin-top: 10px;
  }

  .bad p {
    min-width: 0;
  }

  .inline {
    display: flex;
    align-items: center;
    gap: 10px;
    font-weight: 500;
  }

  select {
    max-width: 100%;
    min-height: 44px;
    padding: 0 10px;
    border: 1px solid var(--border);
    border-radius: 6px;
    background: #fff;
    font-weight: 400;
  }

  .editor {
    gap: 16px;
    max-width: 420px;
  }

  .field {
    display: flex;
    flex-direction: column;
    gap: 5px;
  }

  .field label {
    font-weight: 500;
  }

  .between {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 8px 24px;
  }

  thead strong {
    color: var(--ink);
  }

  .rate {
    display: flex;
    gap: 12px;
  }

  .end {
    align-items: center;
    gap: 10px 20px;
  }

  @media (max-width: 720px) {
    .table tbody > tr > * {
      display: flex;
      grid-column: 1 / -1;
      justify-content: space-between;
      gap: 16px;
      text-align: right;
      white-space: normal;
    }

    .table tbody > tr > * > span:first-child {
      flex: none;
      max-width: 60%;
      text-align: left;
    }
  }
</style>
