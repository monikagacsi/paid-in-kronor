<script lang="ts">
  import Sum from './Sum.svelte'

  let { canSave, onadd, onrestore }: { canSave: boolean; onadd: () => void; onrestore: () => void } = $props()
</script>

<div class="start">
  <div class="words">
    <h1 tabindex="-1">Keep track of what every platform pays you, in SEK</h1>
    <p class="lead">Add a payout and see it in kronor, with the rate and where it came from.</p>
    {#if canSave}
      <div class="buttons"><button id="add" type="button" class="button main" onclick={onadd}>Add your first payout</button><a class="button" href="#import">Import a file</a></div>
      <p>Been here before? <button id="restore" type="button" class="link" onclick={onrestore}>Restore a backup</button></p>
    {:else}
      <div class="message" role="alert">
        <p>
          <strong>This browser won’t let the page save</strong><br />
          A private window or a strict setting can cause this. Payouts would be lost when you close the page, so adding is turned off.
        </p>
      </div>
    {/if}
  </div>

  <figure aria-labelledby="example">
    <figcaption id="example">An example payout</figcaption>
    <Sum sum={{ currency: 'USD', earned: 32000, fee: 6400, rate: { from: 'riksbanken', rate: '10.00', date: '2027-03-22' } }} />
    <p class="quiet small">The figures are made up.</p>
  </figure>

  <div class="words">
    <section>
      <h2>Your records stay in this browser</h2>
      <p>There is no account, no database and no tracking, so we can’t see, share or lose your records.</p>
      <p>It also means we can’t bring them back. Clearing your browser deletes them, and Safari may do it if you stay away for a while. Save a backup now and then.</p>
      {#if canSave}<p>Do you share this computer? <a href="#backup">Lock the log with a passphrase</a></p>{/if}
    </section>
    <section>
      <h2>Made for small, uneven income</h2>
      <p>It suits you if your business is still small and payouts arrive at odd times from several platforms.</p>
      <p>
        It isn’t bookkeeping. If you have a firm, you must also keep books, by hand or in a bookkeeping program. When business picks up, a program
        will serve you better than this log.
      </p>
    </section>
  </div>
</div>

<style>
  .start {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 360px;
    grid-template-rows: auto 1fr;
    gap: 36px 72px;
  }

  .words {
    display: flex;
    flex-direction: column;
    gap: 22px;
    min-width: 0;
  }

  section {
    display: flex;
    flex-direction: column;
    gap: 14px;
    max-width: 58ch;
    padding-top: 18px;
    border-top: 2px solid var(--ink);
  }

  figure {
    box-sizing: border-box;
    grid-row: 1 / span 2;
    grid-column: 2;
    align-self: start;
    padding: 24px 26px;
    background: var(--area);
  }

  figcaption {
    margin-bottom: 12px;
    font-weight: 600;
  }

  figure p {
    margin-top: 8px;
  }

  @media (max-width: 860px) {
    .start {
      display: flex;
      flex-direction: column;
    }

    figure {
      align-self: stretch;
      padding: 18px 20px;
    }
  }
</style>
