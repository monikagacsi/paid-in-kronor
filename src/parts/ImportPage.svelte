<script lang="ts">
  import { tick } from 'svelte'
  import { FileProblem, readTable, type FileProblemKind, type Table } from '../lib/csv.ts'
  import { countPayouts, formatDate } from '../lib/format.ts'
  import { columnsFrom } from '../lib/import.ts'
  import type { Log } from '../lib/log.svelte.ts'
  import type { Payout } from '../lib/payout.ts'
  import Field from './Field.svelte'
  import ImportCheck from './ImportCheck.svelte'
  import Problem from './Problem.svelte'

  type Props = { log: Log; ondone: (payouts: Payout[]) => void; onundo: (id: string) => void; onbyhand: (button: string) => void }
  let { log, ondone, onundo, onbyhand }: Props = $props()

  let file = $state.raw<{ name: string; table: Table } | null>(null)
  let problem = $state.raw<{ name: string; kind: FileProblemKind } | 'no file' | null>(null)
  let chosen = $state<string | null>(null)
  let newName = $state<string | null>('')
  let nameError = $state('')
  let over = $state(false)
  let checking = $state(false)
  let input = $state<HTMLInputElement>()
  let form = $state<HTMLFormElement>()

  const NEW = ''
  const platforms = $derived([...new Set([...log.platforms, ...Object.keys(log.setups)])].sort((a, b) => a.localeCompare(b)))
  const remembered = (platform: string) => Object.hasOwn(log.setups, platform)
  const isNew = $derived(!platforms.length || chosen === NEW)
  const typed = $derived((newName ?? '').trim())
  const platform = $derived(isNew ? (platforms.find((name) => name.toLowerCase() === typed.toLowerCase()) ?? typed) : (chosen ?? ''))

  const imports = $derived.by(() => {
    const groups = new Map<string, Payout[]>()
    for (const payout of log.payouts) {
      if (!payout.imported) continue
      const group = groups.get(payout.imported.id)
      if (group) group.push(payout)
      else groups.set(payout.imported.id, [payout])
    }
    return [...groups].map(([id, payouts]) => ({ id, count: payouts.length, file: payouts[0]!.imported!.file, platform: payouts[0]!.platform, recorded: payouts[0]!.recorded })).sort((a, b) => b.recorded.localeCompare(a.recorded))
  })

  const TITLES: Record<FileProblemKind, (name: string) => string> = {
    'not a CSV': (name) => `We can’t read ${name}`,
    spreadsheet: (name) => `${name} is a spreadsheet`,
    empty: (name) => `${name} has no payouts`,
    broken: (name) => `${name} is damaged`,
    'too large': (name) => `${name} is too large`,
  }
  const HELP: Record<FileProblemKind, string> = {
    'not a CSV': 'Import needs a CSV file. If your platform only has a PDF, add the payouts by hand.',
    spreadsheet: 'Open it in Excel or Numbers and save it as CSV, then choose that file.',
    empty: 'Choose another file, or add the payouts by hand.',
    broken: 'A quotation mark in it never closes, so some rows would be lost. Download the file again.',
    'too large': 'Import takes files up to 20 MB. Download a shorter period.',
  }

  async function open(picked: File | undefined) {
    if (!picked) return
    problem = null
    try {
      const table = readTable(new Uint8Array(await picked.arrayBuffer()))
      file = { name: picked.name, table }
      // A file that looks like the ones from one known platform is most likely from there.
      const alike = platforms.filter((name) => remembered(name) && columnsFrom(log.setups[name]!, table.headers))
      if (chosen === null && alike.length === 1) chosen = alike[0]!
    } catch (error) {
      file = null
      problem = { name: picked.name, kind: error instanceof FileProblem ? error.kind : 'not a CSV' }
    }
  }

  function drop(event: DragEvent) {
    event.preventDefault()
    over = false
    open(event.dataTransfer?.files[0])
  }

  async function next(event: SubmitEvent) {
    event.preventDefault()
    if (!file) {
      problem ??= 'no file'
      document.getElementById('choose-file')?.focus()
      return
    }
    if (!platform) {
      nameError = isNew ? 'Enter the platform’s name' : 'Choose a platform'
      await tick()
      form?.querySelector<HTMLElement>(isNew ? '[name=new-platform]' : '[type=radio]')?.focus()
      return
    }
    checking = true
    await heading()
  }

  async function heading() {
    await tick()
    scrollTo(0, 0)
    document.querySelector('h1')?.focus({ preventScroll: true })
  }

  async function cancel() {
    checking = false
    file = null
    await heading()
  }
</script>

<!-- A file dropped beside the box would otherwise open in the browser instead of the log. -->
<svelte:window ondragover={(event) => event.preventDefault()} ondrop={(event) => event.preventDefault()} />

{#if checking && file}
  <ImportCheck {log} {file} {platform} {ondone} oncancel={cancel} />
{:else}
  <div class="top">
    <h1 tabindex="-1">Import payouts from a file</h1>
    <p class="lead">Download your payout history as a CSV from the platform, then open it here. The file is read on your device and isn’t uploaded.</p>
  </div>
  <div class="columns">
    <form bind:this={form} onsubmit={next} novalidate>
      <div class={['drop', { over }]} role="group" aria-label="File" ondragover={() => (over = true)} ondragleave={() => (over = false)} ondrop={drop}>
        <p>
          {#if file}<strong>{file.name}</strong><br />{/if}
          <span class="quiet">Or drop {file ? 'another' : 'a'} file here</span>
        </p>
        <button id="choose-file" type="button" class="button" onclick={() => input?.click()}>Choose {file || problem ? 'another' : 'a'} file</button>
        <input bind:this={input} type="file" accept=".csv,.tsv,.txt,text/csv,text/plain" hidden onchange={({ currentTarget }) => open(currentTarget.files?.[0]).then(() => (currentTarget.value = ''))} />
      </div>
      {#if problem === 'no file'}
        <Problem title="Choose a file first" />
      {:else if problem}
        <Problem title={TITLES[problem.kind](problem.name)}>{HELP[problem.kind]}</Problem>
        <div class="buttons"><button id="problem-by-hand" type="button" class="button" onclick={() => onbyhand('problem-by-hand')}>Add by hand</button></div>
      {/if}

      {#if platforms.length}
        <fieldset>
          <legend>Which platform is it from?</legend>
          {#each [...platforms, NEW] as name (name)}
            <label class={{ chosen: chosen === name }}>
              <input type="radio" name="platform" value={name} bind:group={chosen} onchange={() => (nameError = '')} />
              <span class="name">{name || 'A new platform'}</span>
              <span class="quiet">{name ? (remembered(name) ? 'Remembered' : 'Quick check the first time') : 'You type its name'}</span>
            </label>
          {/each}
        </fieldset>
        {#if nameError && !isNew}<p role="alert"><strong>{nameError}</strong></p>{/if}
      {:else}
        <h2>Which platform is it from?</h2>
      {/if}
      {#if isNew}
        <div class="new"><Field label="Platform name" name="new-platform" maxlength={80} bind:value={newName} error={typed ? undefined : nameError} /></div>
      {/if}
      <div class="buttons"><button type="submit" class="button main">Continue</button></div>
    </form>

    <aside aria-label="About importing">
      <h2>You set up each platform once</h2>
      <p>Every platform names its columns differently. The first time, you check that we read them correctly. After that we remember.</p>
      <p><strong>Clients need no setup.</strong> One file can hold payouts from many clients, and they all come in together.</p>
      <p>No CSV from your platform? <button id="by-hand" type="button" class="link" onclick={() => onbyhand('by-hand')}>Add the payout by hand</button></p>
    </aside>
  </div>

  {#if imports.length}
    <section>
      <h2>Earlier imports</h2>
      <ul>
        {#each imports as { id, count, file: name, platform: from, recorded } (id)}
          <li>
            <p><strong>{name}</strong><br /><span class="quiet">{countPayouts(count)}, {from}, {formatDate(recorded, 'long')}</span></p>
            <button type="button" class="button" aria-describedby="import-{id}" onclick={() => onundo(id)}>Undo import</button>
            <span id="import-{id}" hidden>{name}, {countPayouts(count)}</span>
          </li>
        {/each}
      </ul>
    </section>
  {/if}
{/if}

<style>
  .top {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .columns {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 300px;
    gap: 36px 64px;
  }

  form,
  aside {
    display: flex;
    flex-direction: column;
    gap: 14px;
    min-width: 0;
  }

  form {
    gap: 24px;
  }

  .drop {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 12px 24px;
    padding: 28px 24px;
    border: 2px dashed var(--border);
    border-radius: 6px;
    overflow-wrap: anywhere;
  }

  .drop.over {
    border-color: var(--ink);
    background: var(--area);
  }

  fieldset {
    min-width: 0;
    margin: 0;
    padding: 0;
    border: 0;
  }

  legend {
    box-sizing: border-box;
    width: 100%;
    padding: 0 0 8px;
    border-bottom: 2px solid var(--ink);
    font: 600 22px/1.3 var(--heading);
  }

  label {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 2px 12px;
    min-height: 44px;
    padding: 10px 8px;
    border-bottom: 1px solid var(--line);
    cursor: pointer;
  }

  label.chosen {
    background: var(--area);
  }

  label input {
    width: 20px;
    height: 20px;
    margin: 0;
    accent-color: var(--ink);
  }

  .name {
    flex: 1;
    min-width: 0;
    font-weight: 500;
    overflow-wrap: anywhere;
  }

  .new {
    max-width: 360px;
  }

  section {
    display: flex;
    flex-direction: column;
    gap: 8px;
    max-width: 756px;
  }

  ul {
    margin: 0;
    padding: 0;
    border-top: 2px solid var(--ink);
    list-style: none;
  }

  li {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 8px 24px;
    padding: 12px 8px;
    border-bottom: 1px solid var(--line);
    overflow-wrap: anywhere;
  }

  @media (max-width: 860px) {
    .columns {
      grid-template-columns: minmax(0, 1fr);
    }
  }
</style>
