<script lang="ts">
  import { tick, untrack } from 'svelte'
  import { readBank } from '../lib/form.ts'
  import { formatAmount, formatDate, plainAmount } from '../lib/format.ts'
  import type { Payout } from '../lib/payout.ts'
  import Dialog from './Dialog.svelte'
  import Field from './Field.svelte'

  /** `onsave` gets the amount in öre, or undefined to go back to the rate. */
  type Props = { payout: Payout; onsave: (ore: number | undefined) => Promise<void>; onclose: () => void }
  let { payout, onsave, onclose }: Props = $props()

  let text = $state<string | null>(untrack(() => (payout.bankOre === undefined ? '' : plainAmount(payout.bankOre, 'SEK'))))
  let tried = $state(false)
  let failed = $state(false)
  let form: HTMLFormElement

  const read = $derived(readBank(text ?? ''))

  async function save(ore: number | undefined) {
    try {
      failed = false
      await onsave(ore)
    } catch {
      failed = true
    }
  }

  async function submit(event: SubmitEvent) {
    event.preventDefault()
    tried = true
    if (read.error === undefined) return save(read.ore)
    await tick()
    form.querySelector<HTMLElement>('[aria-invalid]')?.focus()
  }
</script>

<Dialog title="Bank amount" {onclose}>
  <form bind:this={form} onsubmit={submit} novalidate>
    <p>
      {payout.platform}, {formatDate(payout.date, 'long')}: {formatAmount(payout.earned - payout.fee, payout.currency)}
      {payout.currency} after the fee.
    </p>
    <Field
      label="SEK received"
      name="bank"
      inputmode="decimal"
      bind:value={text}
      error={tried ? read.error : undefined}
      hint="The amount that reached your bank. It is then used instead of the rate."
    />
    {#if failed}
      <p class="message" role="alert"><span><strong>This wasn’t saved</strong><br />The browser may be out of space. What you typed is still here.</span></p>
    {/if}
    <div class="buttons">
      <button type="submit" class="button main">Save</button>
      {#if payout.bankOre !== undefined}
        <button type="button" class="button" onclick={() => save(undefined)}>Use the rate instead</button>
      {/if}
    </div>
  </form>
</Dialog>

<style>
  form {
    display: flex;
    flex-direction: column;
    gap: 16px;
    padding: 20px;
    overflow-wrap: anywhere;
  }
</style>
