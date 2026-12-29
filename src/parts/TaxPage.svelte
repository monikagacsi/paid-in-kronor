<script lang="ts">
  import { tick, untrack } from 'svelte'
  import { localToday } from '../lib/dates.ts'
  import { formatDate, formatWhole, monthName } from '../lib/format.ts'
  import type { Log } from '../lib/log.svelte.ts'
  import { totalSek } from '../lib/payout.ts'
  import { earnedSekOf, estimate, figuresFor, momsRows, roughly, yearOf, yearsWithFigures } from '../lib/tax.ts'
  import BuyersForm from './BuyersForm.svelte'
  import { LINKS } from '../lib/links.ts'
  import CostsForm from './CostsForm.svelte'
  import Icon from './Icon.svelte'
  import MomsTable from './MomsTable.svelte'
  import TaxSettings from './TaxSettings.svelte'

  let { log }: { log: Log } = $props()

  const uid = $props.id()
  const today = localToday()
  const thisYear = today.slice(0, 4)
  const paidYears = $derived([...new Set(log.payouts.map(({ date }) => date.slice(0, 4)))].sort())
  const years = $derived([...new Set([...yearsWithFigures().filter((year) => year <= thisYear), thisYear, ...paidYears])].sort().reverse())

  let year = $state(untrack(() => (paidYears.includes(thisYear) ? thisYear : (paidYears.at(-1) ?? thisYear))))
  /** Reopens the questions for someone who said they have no company. */
  let changing = $state(false)
  let form = $state<'costs' | 'buyers' | null>(null)

  const answers = $derived(yearOf(log.tax, year))
  const figures = $derived(figuresFor(year))
  const payouts = $derived(log.payouts.filter(({ date }) => date.startsWith(year)))
  const total = $derived(totalSek(payouts))
  const result = $derived(
    figures && answers.work && answers.work !== 'none' && log.tax.born !== null
      ? estimate({ figures, born: log.tax.born, year: answers, earnedOre: total.ore + total.feeOre, feeOre: total.feeOre })
      : null,
  )
  const noCompany = $derived(answers.work === 'none' && !changing)
  // On a phone the questions are folded away once they are answered.
  let open = $state(untrack(() => !result))

  const payers = $derived.by(() => {
    const sums = new Map<string, number>()
    for (const payout of payouts) sums.set(payout.platform, (sums.get(payout.platform) ?? 0) + (earnedSekOf(payout) ?? 0))
    return [...sums].map(([name, ore]) => ({ name, kronor: Math.round(ore / 100) })).sort((a, b) => b.kronor - a.kronor)
  })

  /** "January to March 2027": up to now, or to the end of a year that is over. */
  const months = $derived.by(() => {
    if (year < thisYear) return `January to December ${year}`
    const last = payouts.reduce((last, { date }) => (date > last ? date : last), today)
    const month = Number(last.slice(5, 7))
    return month === 1 ? `January ${year}` : `January to ${monthName(month)} ${year}`
  })

  const title = $derived.by(() => {
    if (noCompany) return 'No estimate without a company'
    if (!figures) return `No estimate for ${year}`
    if (!result) return 'Tax estimate'
    const { left, paid } = result
    if (left > 0) return `Set aside about ${kr(roughly(left))} SEK${paid ? ' more' : ''}`
    if (paid) return 'Nothing more to set aside'
    return year < thisYear ? `Nothing to set aside for ${year}` : 'Nothing to set aside yet'
  })

  const kr = (kronor: number) => formatWhole(kronor * 100)
  const less = (kronor: number) => (kronor ? `− ${kr(kronor)}` : '0')

  async function closeForm() {
    const back = form
    form = null
    await tick()
    document.getElementById(`${uid}-${back}`)?.focus()
  }

  async function change() {
    changing = open = true
    await tick()
    document.querySelector<HTMLElement>('[name=work]:checked')?.focus()
  }
</script>

{#snippet line(name: string, amount: string, about = '', strong = false)}
  <tr role="row" class={{ strong }}>
    <th role="rowheader" scope="row">{name}{#if about}<br /><span class="quiet">{about}</span>{/if}</th>
    <td role="cell" class="number">{amount}</td>
  </tr>
{/snippet}

<div class="page">
  <div class="top">
    <h1 tabindex="-1">{title}</h1>
    {#if noCompany}
      <p class="lead">How the fees are paid depends on who pays you, and a foreign payer can change it. We would rather show nothing than a wrong figure.</p>
      <p>Skatteverket explains what to declare. Take the list below with you.</p>
      <div class="buttons"><a class="button main" href={LINKS.noCompany}>Rules for selling services without a company <Icon shape="out" /></a></div>
    {:else if !figures}
      <p class="lead">We have no tax figures for {year}, and we don’t guess. Choose another income year, or read the amounts at Skatteverket.</p>
    {:else if !result}
      <p class="lead">See roughly how much to set aside for tax. It is a rough estimate, not tax advice.</p>
      <p><strong>{answers.work ? 'Enter your birth year to see the estimate.' : 'Say how you work and when you were born to see the estimate.'}</strong> Your birth year decides which rate applies.</p>
    {:else}
      <p class="lead">
        <strong>A rough estimate, not tax advice.</strong> It uses Skatteverket’s {year} rates and leaves out some deductions, so your real tax will differ. Check with Skatteverket or an accountant before you
        declare or pay.
      </p>
      <p class="folded">{months}. {answers.work === 'fa' ? 'FA-skatt' : 'F-skatt'}, {answers.moms ? '' : 'not '}registered for moms, municipal rate {result.municipalPercent}%.</p>
      <div class="buttons folded"><button type="button" class="button" aria-expanded={open} onclick={() => (open = !open)}>{open ? 'Hide' : 'Change'} settings</button></div>
    {/if}
    {#if total.withoutRate}
      <p class="message">
        <span>
          <strong>{total.withoutRate === 1 ? '1 payout has no rate yet and isn’t counted' : `${total.withoutRate} payouts have no rate yet and aren’t counted`}{result ? ', so the estimate is too low' : ''}.</strong>
          <a href="#{year}">See the payouts</a>
        </span>
      </p>
    {/if}
  </div>

  {#if !noCompany || years.length > 1}
    <div class={['settings', { closed: result && !open }]}>
      <div class="year">
        <label for="{uid}-year">Income year</label>
        <select id="{uid}-year" bind:value={year}>{#each years as name (name)}<option value={name}>{name}</option>{/each}</select>
      </div>
      {#if figures && !noCompany}
        {#key year}<TaxSettings {log} {year} {figures} onwork={() => (changing = false)} />{/key}
      {/if}
    </div>
  {/if}

  <div class="rest">
    {#if noCompany}
      <table class="table payers" role="table" aria-label="Income per payer">
        <thead role="rowgroup">
          <tr role="row"><th role="columnheader" scope="col">Paid by, {months}</th><th role="columnheader" scope="col" class="number">SEK before fees</th></tr>
        </thead>
        <tbody role="rowgroup">{#each payers as { name, kronor } (name)}{@render line(name, kr(kronor))}{/each}</tbody>
        <tfoot role="rowgroup">{@render line('Total', kr(payers.reduce((sum, { kronor }) => sum + kronor, 0)))}</tfoot>
      </table>
      <p><button type="button" class="link" onclick={change}>I have a company, change this</button></p>
    {:else if result && figures}
      <table class="table" role="table" aria-label="The estimate">
        <thead role="rowgroup">
          <tr role="row"><th role="columnheader" scope="col">{months}</th><th role="columnheader" scope="col" class="number">SEK</th></tr>
        </thead>
        <tbody role="rowgroup">
          {@render line('Earned, before fees', kr(result.earned))}
          {@render line('Platform fees', less(result.fees))}
          <tr role="row">
            <th role="rowheader" scope="row">Other costs<br /><button id="{uid}-costs" type="button" class="link" onclick={() => (form = 'costs')}>Add or edit costs</button></th>
            <td role="cell" class="number">{less(result.costs)}</td>
          </tr>
          {@render line(result.profit < 0 ? 'Loss' : 'Profit', kr(result.profit), '', true)}
          {@render line(
            'Egenavgifter',
            kr(result.social),
            result.profit <= 0 ? 'The social fees a firm pays for itself. None without a profit'
            : result.socialPercent === '0' ? 'The social fees a firm pays for itself. People your age don’t pay them'
            : `The social fees a firm pays for itself. ${result.socialPercent}% of ${kr(result.base)}, the profit after the ${result.deductionPercent}% standard deduction`,
          )}
          {@render line('Municipal income tax', kr(result.municipal), `${result.municipalPercent}% of ${kr(result.base)}`)}
          {@render line(
            'State income tax',
            kr(result.state),
            result.above ? `${figures.stateTax.ratePercent}% of ${kr(result.above)}, the part above the limit, ${kr(figures.stateTax.limitSek)}`
            : `${answers.work === 'fa' ? 'Your salary and profit together are below' : 'Below'} the limit, ${kr(figures.stateTax.limitSek)}`,
          )}
          {@render line('Preliminary tax paid so far', less(result.paid))}
        </tbody>
        <tfoot role="rowgroup">{@render line(result.left < 0 ? 'Paid more than the estimate' : 'Left to set aside', kr(Math.abs(result.left)))}</tfoot>
      </table>
      <p class="quiet">
        For many people this is on the high side, because it leaves out the basic deduction and the job tax credit. It also leaves out the burial fee and any church fee, and takes for granted that you
        run the firm actively yourself.
      </p>

      {#if answers.moms}
        <MomsTable rows={momsRows(payouts, log.tax.buyers)} buttonId="{uid}-buyers" onsort={() => (form = 'buyers')} />
      {/if}
    {/if}

    {#if !noCompany}
      <section>
        <h2>Read the rules at Skatteverket</h2>
        <ul>
          {#if figures}
            <li><a href={figures.egenavgifterSource.url}>Amounts and percentages for {year}</a>, checked {formatDate(figures.egenavgifterSource.checked, 'long')}</li>
            <li><a href={figures.averageMunicipalRatePercent.source.url}>Average municipal rate, from SCB</a>, checked {formatDate(figures.averageMunicipalRatePercent.source.checked, 'long')}</li>
          {/if}
          <li><a href={LINKS.fskatt}>F-skatt and FA-skatt</a></li>
          <li><a href={LINKS.momsRegister}>When you must register for moms</a></li>
          <li><a href={LINKS.momsExempt}>When you don’t need to</a></li>
        </ul>
      </section>
    {/if}
  </div>
</div>

{#if form === 'costs'}
  <CostsForm costs={answers.costs} {year} moms={answers.moms} onsave={(costs) => log.changeTaxYear(year, { costs }).then(closeForm)} onclose={closeForm} />
{:else if form === 'buyers'}
  <BuyersForm platforms={[...new Set(payouts.map(({ platform }) => platform))].sort((a, b) => a.localeCompare(b))} buyers={log.tax.buyers} onsave={(buyers) => log.changeTax((tax) => ({ ...tax, buyers: { ...tax.buyers, ...buyers } })).then(closeForm)} onclose={closeForm} />
{/if}

<style>
  .page {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 280px;
    grid-template-rows: auto 1fr;
    gap: 32px 64px;
  }

  .settings {
    grid-area: 1 / 2 / span 2;
  }

  .top,
  .rest,
  .settings,
  section {
    display: flex;
    flex-direction: column;
    gap: 8px;
    min-width: 0;
    overflow-wrap: anywhere;
  }

  .settings {
    gap: 24px;
  }

  .rest {
    gap: 16px;
  }

  section {
    margin-top: 16px;
  }

  .rest > .quiet {
    max-width: 68ch;
  }

  .year {
    display: flex;
    flex-direction: column;
    gap: 5px;
  }

  .year label {
    font-weight: 500;
  }

  .year select {
    min-height: 46px;
    padding: 0 10px;
    border: 1px solid var(--border);
    border-radius: 6px;
    background: #fff;
  }

  a.button {
    gap: 8px;
  }

  th .quiet {
    display: inline-block;
    max-width: 34em;
  }

  .strong > * {
    font-weight: 600;
  }

  .payers {
    max-width: 640px;
  }

  ul {
    margin: 0;
    padding-left: 20px;
  }

  li {
    padding-block: 9px;
  }

  .folded {
    display: none;
  }

  @media (max-width: 860px) {
    .page {
      grid-template-columns: minmax(0, 1fr);
      grid-template-rows: none;
      gap: 24px;
    }

    .settings {
      grid-area: auto;
    }

    .folded {
      display: revert;
    }

    .closed {
      display: none;
    }
  }

  @media (max-width: 720px) {
    .table tr {
      padding-inline: 0;
    }
  }
</style>
