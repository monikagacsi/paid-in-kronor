<script lang="ts">
  import { onMount } from 'svelte'
  import { formatDate } from '../lib/format.ts'
  import { LINKS } from '../lib/links.ts'
  import { owner } from '../owner.ts'

  /** `back` shows a way back to the log when the header has none. */
  let { back }: { back: boolean } = $props()

  /** Change this together with the text. */
  const CHANGED = '2026-12-29'
  const PARTS = [
    ['what', 'What this is'], ['books', 'It isn’t bookkeeping'], ['advice', 'It isn’t tax or legal advice'], ['rates', 'Exchange rates'], ['data', 'Your data'], ['liability', 'Liability'],
    ['contact', 'Law and contact'],
  ] as const
  const title = Object.fromEntries(PARTS) as Record<(typeof PARTS)[number][0], string>
  const known = owner.name && owner.email

  // The browser looks for the place before this page is drawn.
  onMount(() => {
    if (location.hash.startsWith('#about-')) document.getElementById(location.hash.slice(1))?.scrollIntoView()
  })
</script>

{#if back}<p><a href="#payouts">Back to the log</a></p>{/if}
<div class="page">
  <div class="text">
    <div class="top">
      <h1 tabindex="-1">About Paid in Kronor</h1>
      <p class="lead">The log helps you keep track. It can’t replace your bookkeeping, and you decide what to declare.</p>
      <p class="quiet">Last changed {formatDate(CHANGED, 'long')}</p>
    </div>

    <section id="about-what">
      <h2>{title.what}</h2>
      <p>
        Paid in Kronor is a small, free project {owner.name ? `made by ${owner.name} ` : ''}for people whose platform income is still modest and irregular. It isn’t connected to, approved by or paid by
        Skatteverket, Riksbanken or any payment platform.
      </p>
    </section>
    <section id="about-books">
      <h2>{title.books}</h2>
      <p>
        If you have a firm, the law says you must keep books. This log, or a spreadsheet you export from it, doesn’t count, because entries can be changed afterwards. You can
        <a href={LINKS.keepBooks}>keep books by hand or in a program</a>, says Bokföringsnämnden.
      </p>
      <p>Keep the platforms’ original files too. When your business grows, we recommend a bookkeeping program or a bookkeeper.</p>
    </section>
    <section id="about-advice">
      <h2>{title.advice}</h2>
      <p>
        The tax figures are rough estimates based on general rules. They can be wrong for you, or out of date. You are responsible for what you record, declare and pay. Check with Skatteverket or an
        accountant before you act on a figure.
      </p>
    </section>
    <section id="about-rates">
      <h2>{title.rates}</h2>
      <p>Rates come from Sveriges Riksbank. They are indicative only and may differ from what your bank or platform used.</p>
    </section>
    <section id="about-data">
      <h2>{title.data}</h2>
      <p>Your payouts stay in your browser, on your device. We have no accounts, database, analytics or advertising cookies, so we can’t see your records or restore them. Backups are up to you.</p>
      <p>Our web host, Cloudflare, sees your IP address when you load the page, as any web host does.</p>
    </section>
    <section id="about-liability">
      <h2>{title.liability}</h2>
      <p>
        The log is free and provided as is, without a promise that it is correct, complete or always available. As far as the law allows, we aren’t liable for losses from using it, such as tax surcharges,
        late fees, wrong figures or lost records.
      </p>
      <p>This doesn’t limit liability for intent or gross negligence, or any right the law gives you that can’t be waived.</p>
    </section>
    <section id="about-contact">
      <h2>{title.contact}</h2>
      {#if known}
        <p>Swedish law applies. Questions, or found a mistake? Write to {owner.name}, {owner.address ? `${owner.address}, ` : ''}<a href="mailto:{owner.email}">{owner.email}</a>.</p>
      {:else}
        <p>Swedish law applies.</p>
        <p class="message"><span><strong>Contact details are missing</strong><br />They are filled in before this page is shared.</span></p>
      {/if}
    </section>
  </div>

  <nav aria-labelledby="on-this-page">
    <p id="on-this-page"><strong>On this page</strong></p>
    <ul>{#each PARTS as [id, name] (id)}<li><a href="#about-{id}">{name}</a></li>{/each}</ul>
  </nav>
</div>

<style>
  .page {
    display: grid;
    grid-template-columns: minmax(0, 35em) minmax(0, 1fr);
    gap: 32px 72px;
  }

  .text,
  .top,
  section {
    display: flex;
    flex-direction: column;
    gap: 10px;
    overflow-wrap: anywhere;
  }

  .text {
    gap: 28px;
  }

  .top {
    gap: 6px;
  }

  nav {
    align-self: start;
    padding-top: 14px;
    border-top: 2px solid var(--ink);
  }

  ul {
    margin: 6px 0 0;
    padding: 0;
    list-style: none;
  }

  li a {
    display: inline-flex;
    align-items: center;
    min-height: 44px;
  }

  @media (max-width: 860px) {
    .page {
      grid-template-columns: minmax(0, 1fr);
    }

    nav {
      display: none;
    }
  }
</style>
