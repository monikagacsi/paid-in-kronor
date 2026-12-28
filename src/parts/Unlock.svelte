<script lang="ts">
  import { onMount, tick } from 'svelte'
  import type { Log } from '../lib/log.svelte.ts'
  import Field from './Field.svelte'
  import Problem from './Problem.svelte'

  type Props = { log: Log; onopen: () => void; onrestore: () => void; ondelete: () => void }
  let { log, onopen, onrestore, ondelete }: Props = $props()

  let passphrase = $state<string | null>('')
  let problem = $state<'wrong' | 'damaged' | null>(null)
  let busy = $state(false)
  let form: HTMLFormElement

  const focus = () => form.querySelector('input')?.focus()
  onMount(focus)

  async function submit(event: SubmitEvent) {
    event.preventDefault()
    if (busy) return
    busy = true
    problem = null
    try {
      if (await log.unlock(passphrase ?? '')) return onopen()
      problem = 'wrong'
    } catch {
      problem = 'damaged'
    }
    busy = false
    await tick()
    focus()
  }
</script>

<div class="locked">
  <h1 tabindex="-1">The log is locked</h1>
  <form bind:this={form} onsubmit={submit} novalidate>
    <Field label="Passphrase" type="password" autocomplete="current-password" bind:value={passphrase} />
    {#if problem === 'wrong'}
      <Problem title="That passphrase didn’t open the log">
        Check capital letters and try again. We can’t reset it, but you can restore a backup, which has its own passphrase.
      </Problem>
    {:else if problem === 'damaged'}
      <Problem title="The passphrase is right, but the log is damaged">You can restore a backup.</Problem>
    {/if}
    <div class="buttons"><button type="submit" class="button main">{busy ? 'One moment…' : 'Open the log'}</button></div>
  </form>
  <section>
    <h2>Forgotten the passphrase?</h2>
    <p>Nobody can reset it. You can restore a backup, or delete everything and start again.</p>
    <div class="buttons">
      <button id="restore" type="button" class="button" onclick={onrestore}>Restore a backup</button>
      <button id="delete" type="button" class="button" onclick={ondelete}>Delete everything</button>
    </div>
  </section>
</div>

<style>
  .locked {
    display: flex;
    flex-direction: column;
    gap: 28px;
    max-width: 460px;
  }

  form,
  section {
    display: flex;
    flex-direction: column;
    gap: 16px;
  }

  section {
    padding-top: 18px;
    border-top: 2px solid var(--ink);
  }
</style>
