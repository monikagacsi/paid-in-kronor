<script lang="ts">
  import { tick, untrack } from 'svelte'
  import { formatWhole } from '../lib/format.ts'
  import type { Log } from '../lib/log.svelte.ts'
  import { groupFor, readBirthYear, readKronor, readMunicipalRate, yearOf, type Figures, type Pension, type Tax, type Work } from '../lib/tax.ts'
  import { LINKS } from '../lib/links.ts'
  import Field from './Field.svelte'
  import Problem from './Problem.svelte'

  // Every answer is saved as soon as it is given.
  let { log, year, figures, onwork }: { log: Log; year: string; figures: Figures; onwork: () => void } = $props()

  const uid = $props.id()
  const answers = $derived(yearOf(log.tax, year))
  const average = $derived(figures.averageMunicipalRatePercent.value)

  const shownKronor = (kronor: number) => (kronor ? formatWhole(kronor * 100) : '')
  const shownIn = (tax: Tax) => {
    const { salary, paid, rate } = yearOf(tax, year)
    return { born: tax.born === null ? '' : String(tax.born), salary: shownKronor(salary), paid: shownKronor(paid), rate: rate ?? average }
  }
  type Name = keyof ReturnType<typeof shownIn>
  const texts = $state<Record<Name, string | null>>(untrack(() => shownIn(log.tax)))
  let errors = $state<Partial<Record<Name, string>>>({})
  let failed = $state(false)

  // The pension question matters only for those who would pay the full rate.
  const asksPension = $derived(log.tax.born !== null && groupFor(figures, log.tax.born, 'no').group === 'full')

  const WORK: [Work, string][] = [['f', 'Own firm, F-skatt'], ['fa', 'Own firm and a job, FA-skatt'], ['none', 'No company']]
  const PENSION: Record<Pension, string> = { no: 'No', pension: 'Full pension all year', sickness: 'Full sjukersättning or aktivitetsersättning, any part of the year' }

  async function save(work: Promise<void>): Promise<boolean> {
    try {
      await work
      failed = false
      return true
    } catch {
      failed = true
      return false
    }
  }

  async function changed(name: Name) {
    const typed = texts[name]
    const text = typed ?? ''
    const read = name === 'born' ? readBirthYear(text, year) : name === 'rate' ? readMunicipalRate(text) : readKronor(text)
    errors = { ...errors, [name]: 'error' in read ? read.error : undefined }
    if ('error' in read) return
    const saved = await save(
      'born' in read ? log.changeTax((tax) => ({ ...tax, born: read.born }))
      // The average stays the average, also when its figure is typed.
      : 'rate' in read ? log.changeTaxYear(year, { rate: read.rate === average ? null : read.rate })
      : log.changeTaxYear(year, { [name]: read.kronor }),
    )
    // Someone may have typed on while it was being saved.
    if (saved && texts[name] === typed) texts[name] = shownIn(log.tax)[name]
  }

  async function setWork(work: Work) {
    if (!(await save(log.changeTaxYear(year, { work })))) return
    onwork()
    await tick()
    // Without a company the questions are gone, so go on from the heading.
    if (document.activeElement === document.body) document.querySelector('h1')?.focus()
  }
</script>

{#snippet field(name: Name, label: string, hint: string, unit?: string)}
  <Field {label} {name} {hint} {...unit ? { unit } : {}} inputmode={name === 'rate' ? 'decimal' : 'numeric'} error={errors[name]} bind:value={texts[name]} onchange={() => changed(name)} />
{/snippet}

<form onsubmit={(event) => event.preventDefault()} novalidate>
  <fieldset>
    <legend>How you work</legend>
    {#each WORK as [work, name] (work)}
      <label class="check"><input type="radio" name="work" value={work} checked={answers.work === work} onchange={() => setWork(work)} />{name}</label>
    {/each}
  </fieldset>

  {#if answers.work !== 'none'}
    {@render field('born', 'Birth year', 'It decides your rate for egenavgifter.')}
    {#if asksPension}
      <div class="select">
        <label for="{uid}-pension">Pension or sickness compensation</label>
        <select id="{uid}-pension" value={answers.pension} aria-describedby="{uid}-pension-hint" onchange={({ currentTarget }) => save(log.changeTaxYear(year, { pension: currentTarget.value as Pension }))}>
          {#each Object.entries(PENSION) as [value, name] (value)}<option {value}>{name}</option>{/each}
        </select>
        <span id="{uid}-pension-hint" class="quiet small">Full pension means both the whole income pension and the whole premium pension.</span>
      </div>
    {/if}
    {#if answers.work === 'fa'}{@render field('salary', 'Yearly salary before tax', 'It can push your profit into state income tax.', 'SEK')}{/if}
    {@render field('paid', 'Preliminary tax paid so far', 'What you have already paid for your firm this year.', 'SEK')}

    <fieldset>
      <legend>Registered for moms?</legend>
      {#each [false, true] as moms (moms)}
        <label class="check"><input type="radio" name="moms" checked={answers.moms === moms} onchange={() => save(log.changeTaxYear(year, { moms }))} />{moms ? 'Yes' : 'No'}</label>
      {/each}
      {#if !answers.moms}
        <p class="quiet small">
          Not sure? You may have to register even below 120,000 SEK, for example if you sell services to companies in other EU countries or buy services from abroad, such as a foreign platform’s fee.
          <a href={LINKS.momsRegister}>Check Skatteverket’s rule</a>
        </p>
      {/if}
    </fieldset>

    {@render field('rate', 'Municipal tax rate', `${average}% is the average for ${year}. Use your own, with the region’s part included.`, '%')}
  {/if}
  {#if failed}<Problem title="This wasn’t saved">The browser may be out of space.</Problem>{/if}
</form>

<style>
  form {
    display: flex;
    flex-direction: column;
    gap: 24px;
  }

  fieldset {
    min-width: 0;
    margin: 0;
    padding: 0;
    border: 0;
  }

  legend {
    padding: 0;
    font-weight: 600;
  }

  .select {
    display: flex;
    flex-direction: column;
    gap: 5px;
  }

  .select label {
    font-weight: 500;
  }

  select {
    width: 100%;
    min-height: 46px;
    padding: 0 10px;
    border: 1px solid var(--border);
    border-radius: 6px;
    background: #fff;
  }
</style>
