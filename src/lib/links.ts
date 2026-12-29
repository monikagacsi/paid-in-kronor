// Every outside link on the site is in this list or in data/tax. A weekly job opens them all, so a page that has
// moved is noticed. Keep this file free of imports: the job runs it with Node alone.

export const LINKS = {
  taxAccount: 'https://www.skatteverket.se/privat/etjansterochblanketter/allaetjanster/tjanster/skattekonto.4.731e901069429e49580001396.html',
  howToPay: 'https://www.skatteverket.se/foretag/skatterochavdrag/skattekontobetalaochfatillbaka/inbetalningtillskattekontot.4.233f91f71260075abe8800014355.html',
  ocrNumber: 'https://www.skatteverket.se/privat/etjansterochblanketter/allaetjanster/oinloggadetjanster/ocrberakning.4.18e1b10334ebe8bc80005111.html',
  declareBusiness: 'https://www.skatteverket.se/foretag/inkomstdeklaration/deklareraenskildnaringsverksamhet.4.133ff59513d6f9ee2ebf00.html',
  acceptedFiles: 'https://www.skatteverket.se/privat/deklaration/lamnaenbilagatilldeklarationen.4.515a6be615c637b9aa46366.html',
  noCompany: 'https://www.skatteverket.se/privat/skatter/arbeteochinkomst/inkomster/tjansteruppdragochgigs/saljatjanster',
  fskatt: 'https://www.skatteverket.se/foretag/drivaforetag/startaochregistrera/fochfaskatt.4.58d555751259e4d661680006355.html',
  payMoms: 'https://www.skatteverket.se/foretag/moms/betalaochfatillbakamoms.4.58d555751259e4d66168000354.html',
  momsRegister: 'https://www.skatteverket.se/foretag/moms/momsregistrering/registreradittforetagformoms.4.deeebd105a602bfe38000256.html',
  momsExempt: 'https://www.skatteverket.se/foretag/moms/momsregistrering/ivissafallbehoverduinteregistreradittforetagformoms.4.3152d9ac158968eb8fd1efe.html',
  momsInEu: 'https://www.skatteverket.se/foretagorganisationer/moms/momsvidhandelmedeulander/momsvidinternationelltjanstehandel.4.76a43be412206334b89800010696.html',
  momsOutsideEu: 'https://www.skatteverket.se/foretag/moms/saljavarorochtjanster/forsaljningtilllanderutanforeu/saljatjanstertilllanderutanforeu.4.361dc8c15312eff6fd3726e.html',
  keepBooks: 'https://www.bfn.se/fragor-och-svar/bokforing/bokforingsprogram/',
} as const

/** The day someone last read these pages and compared them with what the site says. */
export const LINKS_CHECKED = '2026-12-29'
