<script lang="ts">
  import { formatWhole } from '../lib/format.ts'
  import type { MomsRows } from '../lib/tax.ts'
  import { LINKS } from '../lib/links.ts'

  let { rows, buttonId, onsort }: { rows: MomsRows; buttonId: string; onsort: () => void } = $props()
</script>

<section>
  <h2>For your moms return</h2>
  <p>
    These are general rules. Whether you charge moms depends on your buyer and your service, so check your case with Skatteverket. Your buyer is normally whoever your contract is with, which can be the
    platform or its client. Check the platform’s terms.
  </p>
  <table class="table" role="table" aria-label="Sales by buyer, for your moms return">
    <thead role="rowgroup">
      <tr role="row"><th role="columnheader" scope="col">Buyer</th><th role="columnheader" scope="col" class="number">SEK</th><th role="columnheader" scope="col" class="goes">Where it goes</th></tr>
    </thead>
    <tbody role="rowgroup">
      <tr role="row">
        <th role="rowheader" scope="row">Companies in other EU countries</th>
        <td role="cell" class="number">{formatWhole(rows.eu)}</td>
        <td role="cell" class="goes">Box 39, and the buyer’s VAT number in a periodic summary<br /><a href={LINKS.momsInEu}>Rule for EU buyers</a></td>
      </tr>
      <tr role="row">
        <th role="rowheader" scope="row">Companies outside the EU</th>
        <td role="cell" class="number">{formatWhole(rows.outside)}</td>
        <td role="cell" class="goes">Box 40. Keep proof that the buyer is a company<br /><a href={LINKS.momsOutsideEu}>Rule for buyers outside the EU</a></td>
      </tr>
      <tr role="row">
        <th role="rowheader" scope="row">Buyers in Sweden</th>
        <td role="cell" class="number">{formatWhole(rows.sweden)}</td>
        <td role="cell" class="goes">
          Swedish moms, unless an exemption applies.
          {#if rows.sweden}Moms you charge isn’t your income, but the estimate counts any moms in these payouts as income.{/if}
          <br /><a href={LINKS.momsRegister}>When you must register</a>
        </td>
      </tr>
      {#if rows.private}
        <tr role="row">
          <th role="rowheader" scope="row">Private people abroad</th>
          <td role="cell" class="number">{formatWhole(rows.private)}</td>
          <td role="cell" class="goes">It depends on the service<br /><a href={LINKS.momsInEu}>Buyers in the EU</a><br /><a href={LINKS.momsOutsideEu}>Buyers outside the EU</a></td>
        </tr>
      {/if}
      {#if rows.unsortedPlatforms.length}
        <tr role="row" class="unsorted">
          <th role="rowheader" scope="row">Not sorted yet</th>
          <td role="cell" class="number">{formatWhole(rows.unsorted)}</td>
          <td role="cell" class="goes"><p>{rows.unsortedPlatforms.join(', ')}</p><button id={buttonId} type="button" class="button" onclick={onsort}>Say who the buyer is</button></td>
        </tr>
      {/if}
    </tbody>
  </table>
  {#if !rows.unsortedPlatforms.length}<div class="buttons"><button id={buttonId} type="button" class="button" onclick={onsort}>Change the buyers</button></div>{/if}
  <p>
    The amounts are what you earned before fees. You choose the buyer once per platform, and can change it on a single payout. If a foreign platform takes a fee, you may owe moms on that fee too.
    <a href={LINKS.momsRegister}>Check when that applies</a>
  </p>
</section>

<style>
  section {
    display: flex;
    flex-direction: column;
    gap: 8px;
    margin-top: 16px;
  }

  p {
    max-width: 68ch;
  }

  .goes p {
    margin-bottom: 8px;
  }

  .goes {
    width: 50%;
  }

  .unsorted {
    background: var(--area);
  }

  .unsorted th {
    font-weight: 600;
  }

  @media (max-width: 720px) {
    td.goes {
      grid-column: 1 / -1;
      width: auto;
    }
  }
</style>
