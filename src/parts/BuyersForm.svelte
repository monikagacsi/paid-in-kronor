<script lang="ts">
  import { untrack } from 'svelte'
  import { BUYERS, buyerOf, type Buyer } from '../lib/tax.ts'
  import { BUYER_NAMES } from './buyers.ts'
  import Dialog from './Dialog.svelte'
  import Problem from './Problem.svelte'

  type Props = { platforms: string[]; buyers: Record<string, Buyer>; onsave: (buyers: Record<string, Buyer>) => Promise<void>; onclose: () => void }
  let { platforms, buyers, onsave, onclose }: Props = $props()

  const uid = $props.id()
  let rows = $state(untrack(() => platforms.map((platform) => ({ platform, buyer: buyerOf(platform, buyers) ?? ('' as const) }) as { platform: string; buyer: Buyer | '' })))
  let failed = $state(false)

  async function submit(event: SubmitEvent) {
    event.preventDefault()
    try {
      failed = false
      await onsave(Object.fromEntries(rows.flatMap(({ platform, buyer }) => (buyer ? [[platform, buyer]] : []))))
    } catch {
      failed = true
    }
  }
</script>

<Dialog title="Who is the buyer?" {onclose}>
  <form onsubmit={submit} class="dialog-form">
    <p>Your buyer is normally whoever your contract is with, which can be the platform or its client. Check the platform’s terms.</p>
    {#each rows as row, i (row.platform)}
      <div class="row">
        <label for="{uid}-{i}">{row.platform}</label>
        <select id="{uid}-{i}" bind:value={row.buyer}>
          <option value="" disabled={buyerOf(row.platform, buyers) !== undefined}>Not sorted yet</option>
          {#each BUYERS as buyer (buyer)}<option value={buyer}>{BUYER_NAMES[buyer]}</option>{/each}
        </select>
      </div>
    {/each}
    {#if failed}<Problem title="This wasn’t saved">The browser may be out of space.</Problem>{/if}
    <button type="submit" class="button main big">Save</button>
  </form>
</Dialog>

<style>
  .row {
    display: flex;
    flex-direction: column;
    gap: 5px;
  }

  label {
    font-weight: 500;
  }

  select {
    min-height: 46px;
    padding: 0 10px;
    border: 1px solid var(--border);
    border-radius: 6px;
    background: #fff;
  }
</style>
