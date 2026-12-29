<script lang="ts">
  import { tick } from 'svelte'
  import { BackupProblem, missingFrom, openBackup, type Backup, type BackupProblemKind } from '../lib/backup.ts'
  import { countPayouts, formatDate } from '../lib/format.ts'
  import type { Log } from '../lib/log.svelte.ts'
  import { isEmptyTax, noTax } from '../lib/tax.ts'
  import Dialog from './Dialog.svelte'
  import Field from './Field.svelte'
  import Problem from './Problem.svelte'

  let { log, ondone, onclose }: { log: Log; ondone: (count: number, lockDropped: boolean) => void; onclose: () => void } = $props()

  const uid = $props.id()
  let files = $state<FileList>()
  let passphrase = $state<string | null>('')
  let problem = $state<BackupProblemKind | 'no file' | null>(null)
  let backup = $state.raw<Backup | null>(null)
  let busy = $state(false)
  let failed = $state(false)
  let form = $state<HTMLFormElement>()
  let confirm = $state<HTMLButtonElement>()

  const locked = $derived(log.state === 'locked')
  const lost = $derived(backup ? missingFrom(backup.payouts, log.payouts).length : 0)

  const losesTax = $derived(backup && !isEmptyTax(log.tax) && JSON.stringify(backup.tax ?? noTax) !== JSON.stringify(log.tax))

  const TITLES = {
    'no file': 'Choose the backup file first',
    'not a backup': 'This isn’t a backup',
    'newer version': 'This backup was made by a newer version of the page',
    'did not open': 'The backup didn’t open',
    damaged: 'The backup’s contents are damaged',
  }

  async function open(event: SubmitEvent) {
    event.preventDefault()
    if (busy) return
    busy = true
    problem = null
    try {
      const file = files?.[0]
      if (file) backup = await openBackup(await file.text(), passphrase ?? '')
      else problem = 'no file'
    } catch (error) {
      problem = error instanceof BackupProblem ? error.kind : 'not a backup'
    }
    busy = false
    await tick()
    if (problem) form?.querySelector<HTMLElement>(problem === 'did not open' ? '[name=passphrase]' : '[type=file]')?.focus()
    // Nothing to replace, so there is nothing to ask.
    else if (!locked && !log.payouts.length && !losesTax) await restore()
    else confirm?.focus()
  }

  async function restore() {
    if (busy) return
    busy = true
    failed = false
    const wasLocked = locked
    try {
      await log.restore(backup!)
      ondone(backup!.payouts.length, wasLocked)
    } catch {
      failed = true
    }
    busy = false
  }
</script>

<Dialog title="Restore a backup" {onclose}>
  {#if !backup}
    <form bind:this={form} onsubmit={open} novalidate class="dialog-form">
      <div class="file">
        <label for="{uid}-file">Backup file</label>
        <input id="{uid}-file" type="file" bind:files />
        <span class="quiet small">Its name begins with paid-in-kronor-backup.</span>
      </div>
      <Field label="Passphrase" name="passphrase" type="password" autocomplete="off" bind:value={passphrase} hint="The one you chose for this backup." />
      {#if problem}
        <Problem title={TITLES[problem]}>
          {#if problem === 'did not open'}
            The passphrase is wrong, or the file has been changed. Check capital letters and try again. Nothing here was changed.
          {:else if problem === 'newer version'}
            Load the page again and retry.
          {:else if problem !== 'no file'}
            Try another file. Nothing here was changed.
          {/if}
        </Problem>
      {/if}
      <button type="submit" class="button main big">{busy ? 'One moment…' : 'Open backup'}</button>
    </form>
  {:else}
    <div class="dialog-form">
      <p>The backup opened. It holds {countPayouts(backup.payouts.length)}, saved {formatDate(backup.savedOn, 'long')}.</p>
      {#if locked}
        <p>Restoring it <strong>replaces the locked log, which holds {countPayouts(log.lockedCount)}</strong>. Anything that isn’t in the backup is lost. The lock is then off, and you can set a new one.</p>
      {:else if log.payouts.length}
        <p>
          Restoring it replaces the {countPayouts(log.payouts.length)} here.
          {#if lost}
            <strong>{lost} of them {lost === 1 ? 'isn’t' : 'aren’t'} in the backup and will be lost.</strong>
          {:else}
            All of them are in the backup.
          {/if}
        </p>
      {/if}
      {#if losesTax}<p>Your tax details here are different, and are replaced too.</p>{/if}
      {#if failed}<Problem title="The backup wasn’t restored">Nothing was changed. The browser may be out of space.</Problem>{/if}
      <div class="buttons">
        <button bind:this={confirm} type="button" class="button main" onclick={restore}>
          {locked ? 'Replace the locked log' : log.payouts.length ? `Replace ${countPayouts(log.payouts.length)}` : losesTax ? 'Replace my tax details' : 'Try again'}
        </button>
        <button type="button" class="button" onclick={onclose}>Cancel</button>
      </div>
    </div>
  {/if}
</Dialog>

<style>
  .file {
    display: flex;
    flex-direction: column;
    gap: 5px;
    min-width: 0;
  }

  label {
    font-weight: 500;
  }

  .file input {
    min-width: 0;
    max-width: 100%;
    padding: 8px;
    border: 1px solid var(--border);
    border-radius: 6px;
  }

  .file input::file-selector-button {
    min-height: 30px;
    margin-right: 12px;
    font: inherit;
  }
</style>
