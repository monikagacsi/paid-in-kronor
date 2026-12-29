<script lang="ts">
  import { countPayouts, formatDate } from '../lib/format.ts'
  import type { Log } from '../lib/log.svelte.ts'
  import { isEmptyTax } from '../lib/tax.ts'

  type Kind = 'backup' | 'restore' | 'lock' | 'unlock' | 'delete'
  let { log, onopen }: { log: Log; onopen: (kind: Kind, button: string) => void } = $props()
</script>

{#snippet button(kind: Kind, id: string, label: string, main = false)}
  <button {id} type="button" class={['button', { main }]} onclick={() => onopen(kind, id)}>{label}</button>
{/snippet}

<div class="page">
  <h1 tabindex="-1">Backup and lock</h1>

  <section>
    <h2>Backup</h2>
    <p>
      {#if log.notBackedUp}
        <strong>{countPayouts(log.notBackedUp)} {log.notBackedUp === 1 ? 'isn’t' : 'aren’t'} backed up.</strong>
      {:else if log.taxNotBackedUp}
        <strong>Your tax details aren’t backed up.</strong>
      {:else if log.payouts.length}
        <strong>Everything is backed up.</strong>
      {/if}
      {#if log.lastBackup}<span>Last backup: {formatDate(log.lastBackup, 'long')}.</span>{:else}<span>There is no backup yet.</span>{/if}
    </p>
    <p>A backup is one encrypted file with all your payouts and tax details. Use it if this browser’s data is lost, or to move to another device.</p>
    <p>
      {#if log.lasting}
        This browser has agreed to keep your payouts until you clear its data yourself.
      {:else}
        This browser may clear your payouts by itself, for example if you stay away for a while. Save a backup now and then.
      {/if}
    </p>
    <div class="buttons">
      {#if log.payouts.length || !isEmptyTax(log.tax)}{@render button('backup', 'backup', 'Save a backup', true)}{/if}
      {@render button('restore', 'restore', 'Restore a backup')}
    </div>
  </section>

  <section>
    <h2>Lock</h2>
    {#if log.hasLock}
      <p><strong>The lock is on</strong></p>
      <p>Your payouts are encrypted on this device. The log locks when you close or reload the page, or choose “Lock now”. It doesn’t lock by itself while the page is open.</p>
      <div class="buttons">{@render button('unlock', 'lock', 'Remove the lock')}</div>
    {:else}
      <p><strong>The lock is off</strong></p>
      <p>Anyone who uses this browser can open your payouts. With a passphrase they are encrypted on this device.</p>
      <div class="buttons">{@render button('lock', 'lock', 'Set a passphrase')}</div>
    {/if}
  </section>

  <section>
    <h2>Delete everything</h2>
    <p>Removes every payout and setting from this browser. Backup files you have saved stay where they are.</p>
    <div class="buttons">{@render button('delete', 'delete', 'Delete everything')}</div>
  </section>
</div>

<style>
  .page {
    display: flex;
    flex-direction: column;
    gap: 28px;
    max-width: 58ch;
  }

  section {
    display: flex;
    flex-direction: column;
    gap: 14px;
    padding-top: 18px;
    border-top: 2px solid var(--ink);
  }
</style>
