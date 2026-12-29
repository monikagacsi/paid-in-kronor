<script lang="ts">
  import { formatAmount, formatDate } from '../lib/format.ts'
  import { sekOf, type Payout } from '../lib/payout.ts'
  import Icon from './Icon.svelte'
  import Sum from './Sum.svelte'

  type Props = {
    payouts: Payout[]
    total: number
    /** What the table holds, for screen readers. */
    name: string
    label: string
    openId: string | null
    onedit: (payout: Payout) => void
    onbank: (payout: Payout) => void
    ondelete: (payout: Payout) => void
  }
  let { payouts, total, name, label, openId = $bindable(), onedit, onbank, ondelete }: Props = $props()

  function rateFrom({ rate, bankOre, date }: Payout): string {
    if (bankOre !== undefined) return 'Your bank'
    if (rate.from === 'user') return 'Entered by you'
    // The weekday shows at a glance that a weekend or holiday uses an earlier day's rate.
    return rate.from === 'riksbanken' ? `Riksbanken, ${formatDate(rate.date, rate.date === date ? 'short' : 'day')}` : '–'
  }
</script>

<!-- The roles are written out because the phone layout would otherwise stop screen readers from seeing a table. -->
<table class="table payouts" role="table" aria-label={name} aria-colcount="7">
  <thead role="rowgroup">
    <tr role="row">
      <th role="columnheader" aria-colindex="1" scope="col" class="date">Paid</th>
      <th role="columnheader" aria-colindex="2" scope="col" class="name">Platform</th>
      <th role="columnheader" aria-colindex="3" scope="col" class="number earned">Earned</th>
      <th role="columnheader" aria-colindex="4" scope="col" class="number fee">Fee</th>
      <th role="columnheader" aria-colindex="5" scope="col" class="number rate">Rate</th>
      <th role="columnheader" aria-colindex="6" scope="col" class="from">Rate from</th>
      <th role="columnheader" aria-colindex="7" scope="col" class="number sek">SEK</th>
    </tr>
  </thead>
  <tbody role="rowgroup">
    {#each payouts as payout (payout.id)}
      {const open = $derived(openId === payout.id)}
      {const ore = $derived(sekOf(payout))}
      <tr role="row" class={{ open }}>
        <td role="cell" aria-colindex="1" class="date">{formatDate(payout.date, 'short')}</td>
        <th role="rowheader" aria-colindex="2" scope="row" class="name">
          <button id="row-{payout.id}" type="button" class="toggle" aria-expanded={open} onclick={() => (openId = open ? null : payout.id)}>
            {payout.platform}
            <Icon shape={open ? 'down' : 'right'} />
          </button>
        </th>
        <td role="cell" aria-colindex="3" class="number earned">{formatAmount(payout.earned, payout.currency)} {payout.currency}</td>
        <td role="cell" aria-colindex="4" class="number fee">{formatAmount(payout.fee, payout.currency)}</td>
        <td role="cell" aria-colindex="5" class="number rate">{payout.bankOre === undefined && 'rate' in payout.rate ? payout.rate.rate : '–'}</td>
        <td role="cell" aria-colindex="6" class="quiet from">{rateFrom(payout)}</td>
        <td role="cell" aria-colindex="7" class="number sek">
          {#if ore === null}
            <span class="quiet">No rate yet</span>
          {:else}
            {formatAmount(ore, 'SEK')}
            {#if payout.bankOre !== undefined}<span class="phone quiet from-bank">From your bank</span>{/if}
          {/if}
        </td>
      </tr>
      {#if open}
        <tr role="row" class="open details">
          <td role="cell" aria-colindex="1" aria-colspan="7" colspan="7">
            <div class="columns">
              <div class="left"><Sum sum={payout} /></div>
              <div class="right">
                <div>
                  {#if payout.note}<p>{payout.note}</p>{/if}
                  {#if payout.original}<p class="quiet">Original saved in {payout.original}</p>{/if}
                  <p class="quiet small">No. {payout.number}, entered {formatDate(payout.recorded, 'long')}{#if payout.imported}, from {payout.imported.file}{/if}</p>
                </div>
                <div class="buttons">
                  {#if payout.currency !== 'SEK'}
                    <button id="bank-{payout.id}" type="button" class="button" onclick={() => onbank(payout)}>
                      {payout.bankOre === undefined ? 'Enter' : 'Change'} bank amount
                    </button>
                  {/if}
                  <button id="edit-{payout.id}" type="button" class="button" onclick={() => onedit(payout)}>Edit</button>
                  <button type="button" class="button" onclick={() => ondelete(payout)}>Delete</button>
                </div>
              </div>
            </div>
          </td>
        </tr>
      {/if}
    {/each}
  </tbody>
  <tfoot role="rowgroup">
    <tr role="row">
      <th role="rowheader" aria-colindex="1" aria-colspan="6" scope="row" colspan="6">{label}</th>
      <td role="cell" aria-colindex="7" class="number">{formatAmount(total, 'SEK')}</td>
    </tr>
  </tfoot>
</table>

<style>
  .date {
    width: 9%;
    white-space: nowrap;
  }

  .fee,
  .rate {
    width: 9%;
  }

  .from {
    width: 19%;
  }

  .sek {
    width: 13%;
  }

  td.sek {
    font-weight: 600;
  }

  .toggle {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    min-height: 44px;
    margin: -10px 0;
    padding: 0;
    border: 0;
    background: transparent;
    font-weight: inherit;
    text-align: left;
    cursor: pointer;
  }

  .open {
    background: var(--area);
  }

  .open:not(.details) > * {
    border-bottom: 0;
    font-weight: 600;
  }

  .open:not(.details) > td:not(.sek) {
    font-weight: 400;
  }

  .details > td {
    padding: 4px 12px 22px;
  }

  .columns {
    display: flex;
    flex-wrap: wrap;
    gap: 24px 64px;
    padding-left: 9%;
  }

  .left {
    flex: 1 1 380px;
  }

  .right {
    display: flex;
    flex: 1 1 260px;
    flex-direction: column;
    justify-content: space-between;
    gap: 12px;
    min-width: 0;
    overflow-wrap: anywhere;
  }

  @media (max-width: 720px) {
    .name {
      grid-area: 1 / 1;
    }

    .sek {
      grid-area: 1 / 2;
      width: auto;
    }

    .date {
      grid-area: 2 / 1;
      width: auto;
    }

    .earned {
      grid-area: 2 / 2;
    }

    td.fee,
    td.rate,
    td.from {
      display: none;
    }

    .from-bank {
      display: block;
    }

    .payouts .open:not(.details) {
      border-bottom: 0;
      padding-bottom: 0;
    }

    .details > td {
      grid-column: 1 / -1;
      min-width: 0;
      padding: 4px 0 12px;
    }

    .columns {
      padding-left: 0;
    }

    .left,
    .right {
      flex-basis: 100%;
    }
  }
</style>
