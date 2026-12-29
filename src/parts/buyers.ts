import type { Buyer } from '../lib/tax.ts'

export const BUYER_NAMES: Record<Buyer, string> = {
  eu: 'Company in another EU country',
  outside: 'Company outside the EU',
  sweden: 'Buyer in Sweden',
  private: 'Private person abroad',
}

/** Skatteverket's own pages. The addresses are long because the site has no short ones. */
export const RULES = {
  eu: 'https://www.skatteverket.se/foretagorganisationer/moms/momsvidhandelmedeulander/momsvidinternationelltjanstehandel.4.76a43be412206334b89800010696.html',
  outside: 'https://www.skatteverket.se/foretag/moms/saljavarorochtjanster/forsaljningtilllanderutanforeu/saljatjanstertilllanderutanforeu.4.361dc8c15312eff6fd3726e.html',
  register: 'https://www.skatteverket.se/foretag/moms/momsregistrering/registreradittforetagformoms.4.deeebd105a602bfe38000256.html',
  exempt: 'https://www.skatteverket.se/foretag/moms/momsregistrering/ivissafallbehoverduinteregistreradittforetagformoms.4.3152d9ac158968eb8fd1efe.html',
  fskatt: 'https://www.skatteverket.se/foretag/drivaforetag/startaochregistrera/fochfaskatt.4.58d555751259e4d661680006355.html',
  noCompany: 'https://www.skatteverket.se/privat/skatter/arbeteochinkomst/inkomster/tjansteruppdragochgigs/saljatjanster',
}
