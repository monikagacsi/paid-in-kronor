<script lang="ts">
  import { tick } from 'svelte'
  import { countPayouts } from '../lib/format.ts'
  import type { Log } from '../lib/log.svelte.ts'
  import Dialog from './Dialog.svelte'
  import Field from './Field.svelte'
  import NewPassphrase from './NewPassphrase.svelte'
  import Problem from './Problem.svelte'

  type Props = { log: Log; kind: 'lock' | 'unlock' | 'delete'; ondone: () => void; onclose: () => void }
  let { log, kind, ondone, onclose }: Props = $props()

  let passphrase = $state<string | null>('')
  let problem = $state<'wrong' | 'not saved' | null>(null)
  let busy = $state(false)
  let form = $state<HTMLFormElement>()

  const count = $derived(log.state === 'locked' ? log.lockedCount : log.payouts.length)

  async function lock(chosen: string) {
    await log.lock(chosen)
    ondone()
  }

  async function attempt(work: () => Promise<boolean>) {
    if (busy) return
    busy = true
    problem = null
    try {
      if (await work()) ondone()
      else problem = 'wrong'
    } catch {
      problem = 'not saved'
    }
    busy = false
    await tick()
    if (problem === 'wrong') form?.querySelector('input')?.focus()
  }

  function removeLock(event: SubmitEvent) {
    event.preventDefault()
    attempt(() => log.removeLock(passphrase ?? ''))
  }

  const deleteEverything = () => attempt(() => log.deleteEverything().then(() => true))
</script>

{#if kind === 'lock'}
  <Dialog title="Lock the log" {onclose}>
    <NewPassphrase button="Lock the log" failed="The lock wasn’t set" onpassphrase={lock}>
      <p>The page will ask for this passphrase each time it opens.</p>
      <p><strong>Nobody can reset it.</strong> If you forget it, only a backup can bring your payouts back.</p>
      {#if log.notBackedUp}<p>{countPayouts(log.notBackedUp)} {log.notBackedUp === 1 ? 'isn’t' : 'aren’t'} backed up, so save a backup too.</p>{/if}
    </NewPassphrase>
  </Dialog>
{:else if kind === 'unlock'}
  <Dialog title="Remove the lock" {onclose}>
    <form bind:this={form} onsubmit={removeLock} novalidate class="dialog-form">
      <p>Your payouts will then be stored unencrypted, and the page opens without a passphrase.</p>
      <Field label="Passphrase" type="password" autocomplete="current-password" bind:value={passphrase} />
      {#if problem === 'wrong'}<Problem title="That passphrase didn’t open the log">Check capital letters and try again.</Problem>{/if}
      {#if problem === 'not saved'}<Problem title="The lock wasn’t removed">The browser may be out of space.</Problem>{/if}
      <button type="submit" class="button main big">{busy ? 'One moment…' : 'Remove the lock'}</button>
    </form>
  </Dialog>
{:else}
  <Dialog title="Delete everything" {onclose}>
    <div class="dialog-form">
      <p>This deletes {countPayouts(count)}, the lock and all settings from this browser. <strong>It can’t be undone.</strong></p>
      {#if log.state !== 'locked' && log.notBackedUp}<p>{countPayouts(log.notBackedUp)} {log.notBackedUp === 1 ? 'isn’t' : 'aren’t'} backed up.</p>{/if}
      <p>Backup files you have saved stay where they are.</p>
      {#if problem}<Problem title="Nothing was deleted">Close other tabs with this page and try again.</Problem>{/if}
      <div class="buttons">
        <button type="button" class="button main" onclick={deleteEverything}>Delete {countPayouts(count)}</button>
        <button type="button" class="button" onclick={onclose}>Cancel</button>
      </div>
    </div>
  </Dialog>
{/if}
