<script lang="ts">
  import { countPayouts, formatDate } from '../lib/format.ts'
  import type { Log } from '../lib/log.svelte.ts'

  let { log, page, onbackup }: { log: Log; page: 'payouts' | 'import' | 'tax' | 'pay' | 'backup' | 'about'; onbackup: () => void } = $props()

  const unsaved = $derived(log.notBackedUp > 0 || log.taxNotBackedUp)
  const status = $derived.by(() => {
    if (log.notBackedUp) return `${countPayouts(log.notBackedUp)} not backed up.`
    if (log.taxNotBackedUp) return 'Tax details not backed up.'
    return log.payouts.length && log.lastBackup ? `Backed up ${formatDate(log.lastBackup, 'long')}.` : ''
  })
</script>

<header>
  <div class="row">
    <a class="site" href="#payouts">Paid in Kronor</a>
    {#if log.state === 'ready' && (log.payouts.length || !['payouts', 'about'].includes(page) || log.hasLock)}
      <nav aria-label="Main">
        <a href="#payouts" aria-current={page === 'payouts' ? 'page' : undefined}>Payouts</a>
        <a href="#import" aria-current={page === 'import' ? 'page' : undefined}>Import</a>
        <a href="#tax" aria-current={page === 'tax' ? 'page' : undefined}>Tax</a>
        <a href="#pay" aria-current={page === 'pay' ? 'page' : undefined}>Pay and declare</a>
        {#if log.hasLock}<button id="lock-now" type="button" onclick={() => log.lockNow()}>Lock now</button>{/if}
      </nav>
    {/if}
    <div class="status small">
      <!-- A phone has room for the status only. The footer says the rest. -->
      <span class={{ wide: unsaved }}>{#if status}<span class="wide">Stored on this device only.</span>{' '}{status}{:else}Stored on this device only{/if}</span>
      {#if unsaved}
        <button id="header-backup" type="button" onclick={onbackup}>Back up<span class="narrow">&nbsp;{log.notBackedUp ? countPayouts(log.notBackedUp) : 'tax details'}</span></button>
      {/if}
    </div>
  </div>
</header>

<style>
  header {
    background: var(--orange);
  }

  .row {
    display: flex;
    box-sizing: border-box;
    flex-wrap: wrap;
    align-items: center;
    gap: 0 28px;
    width: 100%;
    max-width: 1168px;
    min-height: 60px;
    margin: 0 auto;
    padding-inline: 24px;
  }

  .site {
    padding: 12px 0;
    font: 700 22px/1.5 var(--heading);
    color: var(--ink);
    text-decoration: none;
    white-space: nowrap;
  }

  .site:hover {
    text-decoration: underline;
  }

  nav {
    display: flex;
    flex-wrap: wrap;
    align-self: stretch;
  }

  nav a,
  nav button {
    display: flex;
    align-items: center;
    min-height: 60px;
    padding: 0 16px;
    border: 0;
    background: transparent;
    color: var(--ink);
    text-decoration: none;
    cursor: pointer;
  }

  nav a:hover,
  nav button:hover {
    text-decoration: underline;
  }

  nav a[aria-current] {
    background: #fff;
    font-weight: 600;
  }

  .site:focus-visible,
  nav :focus-visible {
    outline-offset: -5px;
  }

  .status {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px 16px;
    margin-left: auto;
    padding: 8px 0;
  }

  .status button {
    min-height: 44px;
    padding: 0 14px;
    border: 1px solid var(--ink);
    border-radius: 6px;
    background: transparent;
    font-weight: 500;
    cursor: pointer;
  }

  .status button:hover {
    background: var(--area);
  }

  .narrow {
    display: none;
  }

  @media (max-width: 720px) {
    .row {
      gap: 0 16px;
    }

    nav {
      order: 1;
      width: 100%;
      margin-left: -10px;
    }

    nav a,
    nav button {
      min-height: 48px;
      padding: 0 10px;
    }

    .wide {
      display: none;
    }

    .narrow {
      display: inline;
    }
  }
</style>
