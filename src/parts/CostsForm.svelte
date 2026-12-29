<script lang="ts">
  import { tick, untrack } from 'svelte'
  import { explain } from '../lib/form.ts'
  import { plainAmount } from '../lib/format.ts'
  import { parseAmount } from '../lib/money.ts'
  import type { Cost } from '../lib/tax.ts'
  import Dialog from './Dialog.svelte'
  import Field from './Field.svelte'
  import Problem from './Problem.svelte'

  type Props = { costs: Cost[]; year: string; moms: boolean; onsave: (costs: Cost[]) => Promise<void>; onclose: () => void }
  let { costs, year, moms, onsave, onclose }: Props = $props()

  type Row = { id: string; what: string | null; amount: string | null }
  const blank = (): Row => ({ id: crypto.randomUUID(), what: '', amount: '' })
  let rows = $state<Row[]>(untrack(() => (costs.length ? costs.map(({ id, what, ore }) => ({ id, what, amount: plainAmount(ore, 'SEK') })) : [blank()])))
  let tried = $state(false)
  let failed = $state(false)
  let form: HTMLFormElement

  const read = $derived(
    rows.map(({ id, what, amount }) => {
      const [name, text] = [(what ?? '').trim(), (amount ?? '').trim()]
      // An empty row is only a row not used.
      if (!name && !text) return { id }
      const parsed = parseAmount(text, 'SEK')
      return parsed.ok ? { id, cost: { id, what: name, ore: parsed.minor } } : { id, error: explain(parsed.problem, text, 'SEK', 'Enter what it cost') }
    }),
  )

  async function add() {
    rows.push(blank())
    await tick()
    form.querySelector<HTMLElement>('.cost:last-of-type input')?.focus()
  }

  async function remove(i: number) {
    rows.splice(i, 1)
    await tick()
    form.querySelector<HTMLElement>('.add')?.focus()
  }

  async function submit(event: SubmitEvent) {
    event.preventDefault()
    tried = true
    if (read.some(({ error }) => error)) {
      await tick()
      form.querySelector<HTMLElement>('[aria-invalid]')?.focus()
      return
    }
    try {
      failed = false
      await onsave(read.flatMap(({ cost }) => (cost ? [cost] : [])))
    } catch {
      failed = true
    }
  }
</script>

<Dialog title="Other costs in {year}" {onclose}>
  <form bind:this={form} onsubmit={submit} novalidate class="dialog-form">
    <p>What you paid to run your firm, such as equipment or software. Platform fees are already counted.{moms ? ' Leave out moms that you deduct.' : ''}</p>
    {#each rows as row, i (row.id)}
      <div class="cost">
        <Field label="What" name="what" maxlength={120} bind:value={row.what} />
        <Field label="SEK" name="amount" inputmode="decimal" bind:value={row.amount} error={tried ? read[i]?.error : undefined} />
        <button type="button" class="link" aria-label="Remove {row.what || 'this cost'}" onclick={() => remove(i)}>Remove</button>
      </div>
    {/each}
    <div class="buttons"><button type="button" class="button add" onclick={add}>Add a cost</button></div>
    {#if failed}<Problem title="This wasn’t saved">The browser may be out of space. What you typed is still here.</Problem>{/if}
    <button type="submit" class="button main big">Save</button>
  </form>
</Dialog>

<style>
  .cost {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 120px auto;
    align-items: start;
    gap: 12px;
  }

  .cost .link {
    min-height: 46px;
    margin-top: 29px;
  }
</style>
