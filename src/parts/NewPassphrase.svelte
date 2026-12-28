<script lang="ts">
  import { tick, type Snippet } from 'svelte'
  import { checkNew, SHORTEST } from '../lib/passphrase.ts'
  import Field from './Field.svelte'
  import Problem from './Problem.svelte'

  // A form that asks for a new passphrase twice.
  type Props = { button: string; failed: string; onpassphrase: (passphrase: string) => Promise<void>; children: Snippet }
  let { button, failed: failedText, onpassphrase, children }: Props = $props()

  let passphrase = $state<string | null>('')
  let again = $state<string | null>('')
  let shown = $state(false)
  let tried = $state(false)
  let busy = $state(false)
  let failed = $state(false)
  let form: HTMLFormElement

  const errors = $derived(checkNew(passphrase ?? '', again ?? ''))
  const type = $derived(shown ? 'text' : 'password')

  async function submit(event: SubmitEvent) {
    event.preventDefault()
    if (busy) return
    tried = true
    if (errors.passphrase || errors.again) {
      await tick()
      form.querySelector<HTMLElement>('[aria-invalid]')?.focus()
      return
    }
    busy = true
    failed = false
    try {
      await onpassphrase(passphrase!)
    } catch {
      failed = true
    } finally {
      busy = false
    }
  }
</script>

<form bind:this={form} onsubmit={submit} novalidate class="dialog-form">
  {@render children()}
  <Field label="Passphrase" {type} autocomplete="new-password" bind:value={passphrase} error={tried ? errors.passphrase : undefined} hint={`At least ${SHORTEST} characters. Four random words work well.`} />
  <Field label="Type it again" {type} autocomplete="new-password" bind:value={again} error={tried ? errors.again : undefined} />
  <label class="check"><input type="checkbox" bind:checked={shown} /> Show what I type</label>
  {#if failed}<Problem title={failedText}>The browser may be out of space.</Problem>{/if}
  <button type="submit" class="button main big">{busy ? 'One moment…' : button}</button>
</form>
