<script lang="ts">
  import type { Snippet } from 'svelte'
  import { localToday } from '../lib/dates.ts'
  import { formatDate } from '../lib/format.ts'
  import { LINKS, LINKS_CHECKED } from '../lib/links.ts'
  import type { Log } from '../lib/log.svelte.ts'
  import { deadlinesAt, yearOf } from '../lib/tax.ts'
  import Icon from './Icon.svelte'

  let { log, years, onexport }: { log: Log; years: string[]; onexport: (what: 'pdf' | 'books', year: string, button: string) => void } = $props()

  const today = localToday()
  const deadlines = deadlinesAt(today)
  /** The year being declared, if there is anything in it. */
  const year = $derived(deadlines && years.includes(String(deadlines.year)) ? String(deadlines.year) : years[0])
  const now = $derived(yearOf(log.tax, today.slice(0, 4)))
  const before = $derived(yearOf(log.tax, String(Number(today.slice(0, 4)) - 1)))
  const noCompany = $derived(now.work === 'none')
</script>

{#snippet out(href: string, label: string, main = false)}
  <a class={['button', { main }]} {href}>{label} <Icon shape="out" /></a>
{/snippet}

{#snippet part(title: string, text: Snippet, buttons: Snippet)}
  <section>
    <h2>{title}</h2>
    <div class="text">
      {@render text()}
      <div class="buttons">{@render buttons()}</div>
    </div>
  </section>
{/snippet}

<div class="top">
  <h1 tabindex="-1">Pay and declare at Skatteverket</h1>
  <p class="lead">You do both on Skatteverket’s own site. This log can’t see your tax account, and it never sends anything there.</p>
</div>

<div class="parts">
  {#snippet oweText()}<p>Your tax account, skattekontot, shows your balance and upcoming transactions. Go by that figure, not by the estimate in this log.</p>{/snippet}
  {#snippet oweButtons()}{@render out(LINKS.taxAccount, 'Open your tax account', true)}{/snippet}
  {@render part('See what you owe', oweText, oweButtons)}

  {#snippet payText()}
    <p>
      Pay into your tax account by bankgiro. Paying online needs your own OCR number, the reference that tells Skatteverket who is paying. As a private person you can also use Swish from inside the tax
      account.
    </p>
    <p>The money must have arrived by the due date, so pay a few days early. Take the account number from Skatteverket’s page, never from an email or text message.</p>
  {/snippet}
  {#snippet payButtons()}{@render out(LINKS.howToPay, 'How to pay')}{@render out(LINKS.ocrNumber, 'Get your OCR number')}{/snippet}
  {@render part('Pay', payText, payButtons)}

  {#snippet declareText()}
    <p>
      {noCompany ? 'Without a company, you declare what you earned in your own income tax return.' : 'A sole trader reports the result in the NE attachment to the income tax return.'}
      {#if deadlines}For {deadlines.year} the last day {today > deadlines.incomeTax ? 'was' : 'is'} {formatDate(deadlines.incomeTax, 'long')}.{/if}
    </p>
    <p>
      <strong>You can’t upload the CSV or PDF from this log.</strong>
      {#if !noCompany}Skatteverket’s import takes only .sru files, which tax return programs make.{/if}
      Use the PDF to check your figures as you fill in the form.
    </p>
  {/snippet}
  {#snippet declareButtons()}
    {#if noCompany}
      {@render out(LINKS.noCompany, 'Rules for selling services without a company')}
    {:else}
      {@render out(LINKS.declareBusiness, 'Declare your business')}{@render out(LINKS.acceptedFiles, 'Files Skatteverket accepts')}
    {/if}
    {#if year}<button id="export-pdf" type="button" class="button" onclick={() => onexport('pdf', year, 'export-pdf')}>Export {year} as PDF</button>{/if}
  {/snippet}
  {@render part('Declare', declareText, declareButtons)}

  {#if now.moms || before.moms}
    {#snippet momsText()}
      <p>The figures for your moms return are on the <a href="#tax">Tax page</a>. Sales of services to companies in other EU countries also need a periodic summary.</p>
      {#if deadlines}
        <p>
          If you report moms once a year, the last day for {deadlines.year}
          {today > deadlines.momsYearly ? 'was' : 'is'}
          {formatDate(deadlines.momsYearly, 'long')}, or {formatDate(deadlines.momsYearlyWithEuTrade, 'long')} if you trade with other EU countries.
        </p>
      {/if}
    {/snippet}
    {#snippet momsButtons()}{@render out(LINKS.payMoms, 'Pay moms')}{@render out(LINKS.momsInEu, 'EU sales and the periodic summary')}{/snippet}
    {@render part('Moms', momsText, momsButtons)}
  {/if}

  {#if year}
    {#snippet booksText()}
      <p>Send them the CSV and the platforms’ original files. Every payout shows its amount, fee, rate and where the rate came from, so they don’t have to look it up.</p>
    {/snippet}
    {#snippet booksButtons()}<button id="export-books" type="button" class="button" onclick={() => onexport('books', year, 'export-books')}>Export {year} for a bookkeeper</button>{/snippet}
    {@render part('Hand over to a bookkeeper', booksText, booksButtons)}
  {/if}
</div>

<p class="quiet small">Links and dates checked {formatDate(LINKS_CHECKED, 'long')}.</p>

<style>
  .top,
  .text {
    display: flex;
    flex-direction: column;
    gap: 10px;
    min-width: 0;
  }

  .top {
    gap: 6px;
  }

  .parts {
    border-top: 2px solid var(--ink);
  }

  section {
    display: grid;
    grid-template-columns: 240px minmax(0, 1fr);
    gap: 10px 48px;
    padding: 26px 0;
    border-bottom: 1px solid var(--line);
  }

  .text > p {
    max-width: 35em;
  }

  a.button {
    gap: 8px;
  }

  @media (max-width: 720px) {
    section {
      grid-template-columns: minmax(0, 1fr);
    }
  }
</style>
