// Turns the TravelRequirements.info Entry Requirements Dataset (CC BY 4.0) into one
// small file per country: src/data/entry/BR.json has the visit rule for every passport.
//
//   git clone https://github.com/travel-requirements/entry-requirements
//   npm run build:entry -- <that folder>
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const [folder] = process.argv.slice(2)
if (!folder) throw new Error('Give the folder of the cloned dataset')
const read = path => JSON.parse(readFileSync(path))
const out = new URL('../src/data/entry/', import.meta.url)
mkdirSync(out, { recursive: true })

const codes = read(new URL('../src/data/world.json', import.meta.url)).map(c => c.code)
const records = new Map(readdirSync(join(folder, 'destinations')).map(name => {
  const record = read(join(folder, 'destinations', name))
  return [record.iso2, record]
}))
const riskCountries = new Set(read(join(folder, 'yellow-fever.json')).entries.filter(e => e.risk).map(e => e.iso2))

const PASSPORT = {
  '6-months-on-arrival': 'It must be valid for at least 6 months after you arrive.',
  '6-months-beyond-stay': 'It must be valid for at least 6 months after the end of your stay.',
  '3-months-beyond-departure': 'It must be valid for at least 3 months after the day you leave.',
  'valid-for-stay': 'It must be valid for your whole stay.',
}
// Keeps the notes that add a condition. The others only repeat the rule.
const CONDITION = /\b(only|limited|provided|suspend|except|unless|biometric|e-?passport|must|calendar year|in any|within any|every 180|extend|non-extendible|before the date|over \d+ years|if they|holders of|until|vaccin|in total|total of)/i

// Leaves out fees, insurance and permits for one region
const FORM = /^(?!.*Galápagos).*(card|form|declaration|registration|ticket)/i
const money = fee => (fee?.amount == null ? null : fee.amount === 0 ? 'free' : `${fee.amount} ${fee.currency}`)
const https = url => (url?.startsWith('https:') ? url : undefined)

let unconfirmed = 0
for (const code of codes) {
  const record = records.get(code)
  const { visaPolicy, visaTypes, entryRequirements: needs } = record
  const types = new Map(visaTypes.map(t => [t.id, t]))

  // Passports with the same rule share one entry
  const rules = new Map()
  for (const passport of codes) {
    if (passport === code) continue
    let row = visaPolicy.byPassport[passport]
    // Vatican City has no border control of its own: people enter through Italy
    let policy = visaPolicy
    if (code === 'VA' && row.requirement === 'unconfirmed') {
      policy = records.get('IT').visaPolicy
      row = policy.byPassport[passport]
    }
    if (row.requirement === 'unconfirmed') unconfirmed++
    const source = row.source ?? policy.defaultSource
    const method = { evisa: 'evisa', eta: 'eta', 'visa-on-arrival': 'visa-on-arrival', 'embassy-visa': 'embassy' }[row.requirement]
    const visa = (row.visaTypes ?? []).map(id => types.get(id)).find(t => t?.category === 'tourist' && t.method === method)
    const rule = {
      need: row.requirement,
      days: row.maxStayDays ?? undefined,
      note: CONDITION.test(row.notes) ? row.notes : undefined,
      visa: visa && { name: visa.name, fee: money(visa.fee) ?? undefined, apply: https(visa.applyUrl) },
      url: https(source.url) ?? https(policy.defaultSource.url),
      checked: source.lastVerified,
    }
    const key = JSON.stringify(rule)
    if (!rules.has(key)) rules.set(key, { ...rule, for: [] })
    rules.get(key).for.push(passport)
  }

  const { passportValidity: validity, onwardTicket: ticket, proofOfFunds: funds, travelInsurance: insurance } = needs
  const wanted = item => item.required && item.appliesTo === 'all' && https(item.source?.url)
  const fever = needs.vaccinations.find(v => v.id === 'yellow-fever' && ['always', 'arriving-from-risk-country'].includes(v.requiredWhen))
  const border = [
    PASSPORT[validity.rule] && https(validity.source.url) && { title: 'Your passport', text: PASSPORT[validity.rule], url: validity.source.url },
    wanted(ticket) && { title: 'Ticket out', text: 'You must show a return or onward ticket.', url: ticket.source.url },
    wanted(funds) && {
      title: 'Proof of money',
      text: `You may have to show that you can pay for your stay${funds.amount?.value ? `: ${funds.amount.value.toLocaleString('en-US')} ${funds.amount.currency}${funds.amount.per ? ` per ${funds.amount.per}` : ''}` : ''}.`,
      url: funds.source.url,
    },
    wanted(insurance) && { title: 'Travel insurance', text: 'You must have travel insurance.', url: insurance.source.url },
  ].filter(Boolean)

  const forms = needs.declarations
    .filter(d => d.mandatory && d.submitAt === 'before-travel' && FORM.test(d.name) && https(d.url ?? d.source?.url))
    .map(d => ({
      title: `Fill in the ${d.name}`,
      text: [d.submitWindow && `${d.submitWindow}.`, money(d.fee) === 'free' && 'It is free.', 'Do it on the official site.'].filter(Boolean).join(' '),
      url: d.url ?? d.source.url,
    }))

  const data = {
    rules: [...rules.values()],
    border: border.length ? border : undefined,
    forms: forms.length ? forms : undefined,
    yellowFever: fever && https(fever.source.url) && {
      url: fever.source.url,
      // Everyone, or only people who come from a country with a risk of yellow fever
      from: fever.requiredWhen === 'always' ? undefined : [...riskCountries].filter(c => codes.includes(c)),
    } || undefined,
  }
  writeFileSync(new URL(`${code}.json`, out), JSON.stringify(data, null, 1) + '\n')
}
console.log(`${codes.length} files. ${unconfirmed} of ${codes.length * (codes.length - 1)} rules have no confirmed official source.`)
