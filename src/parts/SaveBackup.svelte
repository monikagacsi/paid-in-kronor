<script lang="ts">
  import { tick } from 'svelte'
  import { backupName, saveBackup, type Backup } from '../lib/backup.ts'
  import { saveFile } from '../lib/download.ts'
  import { countPayouts } from '../lib/format.ts'
  import type { Log } from '../lib/log.svelte.ts'
  import { isEmptyTax } from '../lib/tax.ts'
  import Dialog from './Dialog.svelte'
  import NewPassphrase from './NewPassphrase.svelte'
  import Problem from './Problem.svelte'

  let { log, ondone, onclose }: { log: Log; ondone: (count: number) => void; onclose: () => void } = $props()

  let made = $state.raw<{ backup: Backup; name: string; text: string } | null>(null)
  let failed = $state(false)
  const contents = $derived(
    [log.payouts.length > 1 ? `all ${countPayouts(log.payouts.length)}` : log.payouts.length && 'your payout', !isEmptyTax(log.tax) && 'your tax details'].filter(Boolean).join(' and '),
  )
  let confirm = $state<HTMLButtonElement>()

  const download = ({ name, text }: { name: string; text: string }) => saveFile(name, text, 'application/json')

  async function make(passphrase: string) {
    const backup = log.snapshot()
    const file = { backup, name: backupName(backup.savedOn), text: await saveBackup(backup, passphrase) }
    download(file)
    made = file
    await tick()
    confirm?.focus()
  }

  async function finish() {
    try {
      await log.markBackedUp(made!.backup)
      ondone(made!.backup.payouts.length)
    } catch {
      failed = true
    }
  }
</script>

<Dialog title="Save a backup" {onclose}>
  {#if !made}
    <NewPassphrase button="Save backup" failed="The backup wasn’t made" onpassphrase={make}>
      <p>The file will hold {contents}, encrypted with this passphrase.</p>
      <p><strong>Nobody can reset it.</strong> Without the passphrase, the file can’t be opened. Keep it in a password manager or on paper.</p>
    </NewPassphrase>
  {:else}
    <div class="dialog-form">
      <p>Look for <strong>{made.name}</strong> in your downloads.</p>
      <p>Keep a copy somewhere other than on this device, such as on a USB stick or in your cloud storage. Nobody can read it without the passphrase.</p>
      {#if failed}<Problem title="The backup date wasn’t saved">Your file is still good. The browser may be out of space.</Problem>{/if}
      <div class="buttons">
        <button bind:this={confirm} type="button" class="button main" onclick={finish}>I have the file</button>
        <button type="button" class="button" onclick={() => download(made!)}>Save it again</button>
      </div>
    </div>
  {/if}
</Dialog>
