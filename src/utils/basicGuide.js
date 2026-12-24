import basics from '../data/basics.json'
import agreements from '../data/agreements.json'
import { inSentence } from './guides'

// Builds a guide for any passport and country from public data, in the same shape
// as the researched files in src/data/guides, so no pair is ever empty.

const IATA = 'https://www.iata.org/en/travel-centre/'
const HCCH = 'https://www.hcch.net/en/instruments/conventions/specialised-sections/apostille'
const FACTBOOK = 'https://github.com/factbook/factbook.json'
const WORLD_LAWS = 'https://guides.loc.gov/nations-world'
const TAX = 'https://taxsummaries.pwc.com/'
const DRIVING_SIDE = 'https://en.wikipedia.org/wiki/Left-_and_right-hand_traffic'

function apostille(code) {
  const status = basics[code].apostille
  if (!status) return null
  if (/^\d/.test(status)) return new Date() >= new Date(status) ? 'yes' : null // joins on that date
  return status
}

function documentsText(from, to) {
  const [home, away] = [apostille(from.code), apostille(to.code)]
  if (!home || !away) {
    return `Papers from ${inSentence(from)} need consular legalisation: first your own foreign ministry stamps them, then the embassy of ${inSentence(to)}. Start early, and ask the embassy which papers need a sworn translation.`
  }
  const doubt = home === 'disputed' || away === 'disputed'
    ? ' A few member countries do not accept each other’s apostilles, so confirm with the embassy first.'
    : ''
  return `Get an apostille on birth, marriage, degree and police certificates before you go. ${from.name} and ${inSentence(to)} are both in the Apostille Convention, so one certificate is enough.${doubt}`
}

function lawText(legal) {
  const notes = [
    [/common.law/i, 'In common law, past court decisions count alongside written laws.'],
    [/civil|code/i, 'In civil law, the written codes come first.'],
    [/islamic|sharia/i, 'Islamic law can apply to family matters or more widely.'],
    [/customary|traditional/i, 'Customary law can apply locally, often to family and land.'],
  ]
  return [`${legal}.`, ...notes.filter(([pattern]) => pattern.test(legal)).map(([, note]) => note)].join(' ')
}

function buildVisa(from, to) {
  const { govuk } = basics[to.code]
  const treaties = agreements.filter(a => a.from.includes(from.code) && a.to.includes(to.code))
  const visaFree = treaties.some(a => a.visaFree)
  const official = to.code === 'GB'
    ? { name: 'Check on the official UK site', text: 'Answer a few questions and the UK government tells you if you need a visa for a visit, work or study.', url: 'https://www.gov.uk/check-uk-visa' }
    : govuk && {
      name: 'Find the official immigration site',
      text: from.code === 'GB'
        ? `Entry rules for British citizens going to ${inSentence(to)}, with links to the official visa sites.`
        : `This UK government page covers passports, vaccines and customs for ${inSentence(to)}, and often links to the official visa sites. It is written for British travellers, so do not use its visa rule for your passport.`,
      url: `https://www.gov.uk/foreign-travel-advice/${govuk}/entry-requirements`,
    }
  return {
    entry: {
      text: visaFree
        ? 'You do not need a visa to visit. Check which passport or identity card you must carry.'
        : `Check if a passport from ${inSentence(from)} needs a visa for ${inSentence(to)}, even for a short trip. The IATA Travel Centre gives the rule for your passport and dates.`,
      url: IATA,
    },
    agreements: treaties,
    paths: [
      official,
      !visaFree && {
        name: 'Staying to live',
        text: `Common ways to stay are a job offer, study, joining family, or investing. Ask the embassy of ${inSentence(to)} which are open to you, what they cost and how long they take. Do not plan to work on a visitor visa.`,
      },
    ].filter(Boolean),
  }
}

function buildSteps(from, to) {
  const facts = basics[to.code]
  const shared = to.languages.find(l => from.languages.includes(l))
  return [
    { stage: 'Before you leave', title: 'Check the visa rule for your passport', text: 'Do this before you buy a ticket. Also check how many months your passport must still be valid.', url: IATA },
    { stage: 'Before you leave', title: 'Get your documents accepted abroad', text: documentsText(from, to), url: HCCH },
    !shared && to.languages.length > 0 && {
      stage: 'Before you leave',
      title: 'Plan for the language',
      text: `Expect forms and offices to use ${new Intl.ListFormat('en', { type: 'disjunction' }).format(to.languages.slice(0, 3))}. Find a sworn translator for your main documents.`,
    },
    { stage: 'Before you leave', title: 'Set aside money', text: `The currency is the ${to.currencyName} (${to.currency}). Keep enough for a rent deposit and three months of living costs. The Costs tab helps you estimate.` },
    { stage: 'On arrival', title: 'Ask where to register', text: 'Many countries want newcomers to register an address or collect a residence card soon after arriving. Ask at the border or town hall what the deadline is.' },
    { stage: 'On arrival', title: 'Get a local phone number', text: `Local numbers start with ${facts.dial}. Banks and offices often send codes to a local number.` },
    { stage: 'First 90 days', title: 'Sort out tax', text: 'Ask for a local tax number, and find out when you become a tax resident. Many countries use 183 days in a year. Check that you will not be taxed twice.', url: TAX },
    { stage: 'First 90 days', title: 'Get health cover', text: 'Ask if your permit gives you public health care. Keep private or travel insurance until it does.' },
    {
      stage: 'First 90 days',
      title: 'Check your driving licence',
      text: `${facts.left ? 'Cars drive on the left.' : 'Cars drive on the right.'} Ask how long your licence from ${inSentence(from)} is valid, and if you can exchange it without a new test.`,
      url: DRIVING_SIDE,
    },
    { stage: 'Ongoing', title: 'Renew your permit early', text: 'Put the expiry date in your calendar and ask about renewal at least three months before. Gaps can reset the years you need for permanent residence.' },
  ].filter(Boolean)
}

function buildRules(from, to) {
  const { legal, citizenship, left } = basics[to.code]
  return [
    legal && { topic: 'How the law works', text: lawText(legal), url: FACTBOOK, source: 'The World Factbook' },
    { topic: 'Where to read the laws', text: `The Library of Congress lists official sources for each country: constitution, laws, courts and government. Choose ${inSentence(to)} from its list.`, url: WORLD_LAWS },
    {
      topic: 'Becoming a citizen',
      text: `${citizenship
        ? `You can usually apply after ${citizenship.years} of legal residence.`
        : 'Most countries ask for several years of legal residence, a clean record and often a language test. The years change often, so look up the current nationality law.'
      } Ask both countries if you may keep your first passport.`,
      url: citizenship?.url ?? WORLD_LAWS,
    },
    { topic: 'Foreign documents', text: documentsText(from, to), url: HCCH },
    { topic: 'Driving', text: left ? 'Cars drive on the left.' : 'Cars drive on the right.', url: DRIVING_SIDE },
    { topic: 'Income tax', text: 'PwC keeps free summaries of tax rates and residence rules for about 145 countries and territories. Look for yours there, then confirm with the tax office.', url: TAX },
  ].filter(Boolean)
}

export function buildBasicGuide(from, to, unitedStates) {
  const home = basics[from.code].level ? from : unitedStates
  return {
    visa: buildVisa(from, to),
    steps: buildSteps(from, to),
    rules: buildRules(from, to),
    costs: {
      ...basics[to.code],
      home,
      // How prices there compare with home, where 1 is the same
      ratio: basics[to.code].level && basics[to.code].level / basics[home.code].level,
      homeIncome: basics[home.code].income,
    },
  }
}
