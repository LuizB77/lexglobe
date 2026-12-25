import basics from '../data/basics.json'
import agreements from '../data/agreements.json'
import { inSentence } from './guides'

// Builds a guide for any passport and country, in the same shape as the researched
// files in src/data/guides, so no pair is ever empty. The visit rules come from
// src/data/entry. Ways to stay come from the researched guides, without the parts
// that are only for Brazilians.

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

// The visit rule for one passport, in plain words
function entryText({ need, days, visa, note }, from, to) {
  const place = inSentence(to)
  // Travellers reach Vatican City through Italy
  const office = to.code === 'VA' ? 'Italy' : place
  const years = days && days % 365 === 0 && days / 365
  const time = years ? `${years} year${years > 1 ? 's' : ''}` : `${days} days`
  const stay = days ? ` You can stay for up to ${time}.` : ''
  const price = visa?.fee === 'free' ? ' It is free.' : visa?.fee ? ` It costs about ${visa.fee}.` : ''
  const texts = {
    'visa-free': `You do not need a visa to visit ${place}.${stay || ' Check how long you can stay at the link.'}`,
    'freedom-of-movement': `You do not need a visa. An agreement lets citizens of ${inSentence(from)} enter ${place} freely.${stay}`,
    eta: `You do not need a visa, but you must get an online travel permit before you go.${price}${stay}`,
    evisa: `You need a visa, and you can ask for it online before you travel.${price}${stay}`,
    'visa-on-arrival': `You can get a visa when you arrive in ${place}.${price}${stay}`,
    'embassy-visa': `You need a visa before you travel. Ask at an embassy or visa centre of ${office}.${price}${stay}`,
    'visa-required': `You need a visa before you travel to ${place}. Ask the embassy how to apply.${stay}`,
    'travel-permit': 'You need a special travel permit, not a visa.',
    banned: `People with this passport cannot enter ${place} for a visit right now, apart from a few exceptions.`,
    unconfirmed: `We could not confirm this rule on an official site, so ask the embassy of ${office} before you buy a ticket.`,
  }
  const paused = need === 'embassy-visa' && /suspend/i.test(note ?? '')
  return paused ? `You need a visa, but ${place} has paused most visas for people with this passport.` : texts[need]
}

const moveFreely = (from, to) => agreements.some(a => a.visaFree && a.from.includes(from.code) && a.to.includes(to.code))

function buildVisa(from, to, entry, stay) {
  const rule = entry.rules.find(x => x.for.includes(from.code))
  const free = moveFreely(from, to)
  const paths = free ? [] : stay?.paths ?? []
  return {
    entry: {
      text: entryText(rule, from, to),
      note: rule.note,
      url: rule.need === 'unconfirmed' ? IATA : rule.url,
      apply: rule.visa?.apply,
      checked: rule.need === 'unconfirmed' ? undefined : rule.checked,
    },
    border: entry.border ?? [],
    agreements: agreements.filter(a => a.from.includes(from.code) && a.to.includes(to.code)),
    paths: paths.length || free ? paths : [{
      name: 'Staying to live',
      text: `Common ways to stay are a job offer, study, joining family, or investing. Ask the embassy of ${inSentence(to)} which are open to you, what they cost and how long they take.`,
    }],
    // These were written with Brazilians in mind, and the panel says so
    borrowed: paths.length > 0,
  }
}

function buildSteps(from, to, entry, stay) {
  const facts = basics[to.code]
  const rule = entry.rules.find(x => x.for.includes(from.code))
  const researched = moveFreely(from, to) ? [] : stay?.steps ?? []
  const needsVisa = ['evisa', 'embassy-visa', 'visa-required'].includes(rule.need)
  const covered = pattern => researched.some(s => pattern.test(s.title))
  const visaCovered = needsVisa && covered(/^get (your|the) visa/i)
  const { yellowFever } = entry
  const online = ['eta', 'evisa'].includes(rule.need)
  const shared = to.languages.find(l => from.languages.includes(l))
  const passport = entry.border?.find(b => b.title === 'Your passport')
  const general = [
    !visaCovered && {
      stage: 'Before you leave',
      title: needsVisa ? 'Get your visa' : rule.need === 'eta' ? 'Get your online travel permit' : 'Check the visit rule before you buy a ticket',
      text: online && rule.visa?.apply ? 'Ask for it on the official site. Other sites may charge extra.' : entryText(rule, from, to),
      url: (online && rule.visa?.apply) || (rule.need === 'unconfirmed' ? IATA : rule.url),
    },
    passport && !covered(/passport/i) && { stage: 'Before you leave', title: 'Check your passport', text: passport.text, url: passport.url },
    yellowFever && (!yellowFever.from || yellowFever.from.includes(from.code)) && {
      stage: 'Before you leave',
      title: 'Get your yellow fever certificate',
      text: yellowFever.from
        ? `You need one if you come from ${inSentence(from)}, because of the risk of yellow fever there.`
        : 'Travellers must show one.',
      url: yellowFever.url,
    },
    ...(covered(/arrival card|arrival form|entry form|declaration/i) ? [] : entry.forms ?? []).map(form => ({ stage: 'Before you leave', ...form })),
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
  // General advice covers only the stages that have no researched steps, apart from what to do before leaving
  const has = stage => researched.some(s => s.stage === stage)
  return [...general.filter(s => s.stage === 'Before you leave' || !has(s.stage)), ...researched]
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

// `entry` is the country's file in src/data/entry. `stay` has researched paths and steps, if any.
export function buildBasicGuide(from, to, unitedStates, entry, stay) {
  const home = basics[from.code].level ? from : unitedStates
  return {
    visa: buildVisa(from, to, entry, stay),
    steps: buildSteps(from, to, entry, stay),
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
