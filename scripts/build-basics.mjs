// Rebuilds src/data/basics.json, the public facts behind every basic guide.
//   git clone --depth 1 https://github.com/factbook/factbook.json /tmp/factbook
//   npm run build:basics -- /tmp/factbook
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const PPP_URL = 'https://raw.githubusercontent.com/datasets/ppp/main/data/ppp-gdp.csv'
const COUNTRIES_URL = 'https://raw.githubusercontent.com/mledoze/countries/master/countries.json'

const factbookDir = process.argv[2]
if (!factbookDir) {
  console.error('Give the folder of a factbook/factbook.json clone')
  process.exit(1)
}

const world = JSON.parse(readFileSync(new URL('../src/data/world.json', import.meta.url)))
const list = text => new Set(text.trim().split(/\s+/))

// https://en.wikipedia.org/wiki/Left-_and_right-hand_traffic
const DRIVES_LEFT = list(`AG AU BS BD BB BT BW BN CY DM SZ FJ GD GY HK IN ID IE JM JP KE KI LS MO MW MY MV MT
  MU MZ NA NR NP NZ PK PG KN LC VC WS SC SG SB ZA LK SR TZ TH TL TO TT TV UG GB ZM ZW`)

// https://www.hcch.net/en/instruments/conventions/status-table/?cid=41, read December 23, 2026.
// Hong Kong and Macau are covered through China.
const APOSTILLE = list(`AL AD AG AR AM AU AT BS BH BB BY BE BZ BO BA BW BR BN BG CV CA CL CO CR HR CY CZ DK DM
  EC SV EE SZ FJ FI FR GE DE GR GD GT GY HN HK HU IS ID IE IL IT JM JP KZ LV LS LI LT LU MO MW MT MH MU MX MC ME
  NA NL NZ NI MK NO OM PW PA PY PL PT KR MD RO RU KN LC VC WS SM ST SA RS SC SG SK SI ZA ES SR SE CH TO TT TR UA
  GB US UY VU VE`)
// Members whose apostilles some other members do not accept
const APOSTILLE_DISPUTED = list('DZ AZ BD BI CN DO IN XK KG LR MN MA PK PE PH RW SN TJ TN UZ VN')
const APOSTILLE_FROM = { TH: '2027-02-28' }

// Address of the page on https://www.gov.uk/foreign-travel-advice, where it is not just the name
const GOV_UK = {
  BS: 'the-bahamas', GM: 'the-gambia', CD: 'democratic-republic-of-the-congo', CI: 'cote-d-ivoire',
  FM: 'federated-states-of-micronesia', MO: 'macao', NR: 'naoero', KN: 'st-kitts-and-nevis', LC: 'st-lucia',
  VC: 'st-vincent-and-the-grenadines', TR: 'turkey', US: 'usa', GB: null, VA: null,
}
const slug = name => name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z]+/g, '-')

// Years of residence before you can apply, only where an official page confirms them.
// The Factbook figures are left out: several were out of date.
const CITIZENSHIP = {
  DE: { years: '5 years', url: 'https://www.bundesregierung.de/breg-en/federal-government/federal-cabinet-naturalisation-2351972' },
  SE: { years: '8 years', url: 'https://www.migrationsverket.se/en/about-the-swedish-migration-agency/the-swedish-migration-agency-answers/2026/2026-07-17-how-do-you-become-a-swedish-citizen.html' },
}
const LEGAL = {
  AF: 'the Taliban apply their own interpretation of Islamic law',
  HU: 'civil law system',
  NE: 'rule by decree since the 2023 coup; before that, mixed system of civil, Islamic and customary law',
  LY: 'legal system in flux since the 2011 revolution',
}

// The official exchange rate says little about real prices here
const NO_PRICE_LEVEL = list('CU ER IR KP MM SD SS SY TM VE YE')
// The World Bank gives these in another currency, or not at all, so GDP figures are compared instead
const PRICE_LEVEL_FROM_GDP = list('AF GN LI LR MC PS SO ZW')
const EURO_LOCK = { BG: 1.95583 } // Factbook rate is in leva, the World Bank already counts in euros

const clean = text => text
  .replace(/<[^>]+>/g, '').replace(/&eacute;/g, 'é').replace(/&nbsp;|\u00a0/g, ' ').replace(/\s+/g, ' ').trim()

const yearly = section => Object.entries(section ?? {})
  .map(([key, value]) => ({ year: Number(key.slice(-4)), text: value?.text }))
  .filter(x => x.year && x.text)
  .sort((a, b) => b.year - a.year)

function latest(section, pattern) {
  const [first] = yearly(section)
  const value = first && Number(first.text.match(pattern)?.[1].replace(/,/g, ''))
  return Number.isFinite(value) ? [value, first.year] : undefined
}

function dollars(section) {
  const text = section?.text ?? yearly(section)[0]?.text ?? ''
  const [, number, unit] = text.match(/\$([\d.,]+) (trillion|billion|million)/) ?? []
  return number && Number(number.replace(/,/g, '')) * { trillion: 1e12, billion: 1e9, million: 1e6 }[unit]
}

// The Factbook has its own country codes, so files are matched by internet domain
const factbook = new Map()
for (const region of readdirSync(factbookDir, { withFileTypes: true })) {
  if (!region.isDirectory() || region.name === 'meta' || region.name.startsWith('.')) continue
  for (const name of readdirSync(join(factbookDir, region.name)).filter(n => n.endsWith('.json'))) {
    const data = JSON.parse(readFileSync(join(factbookDir, region.name, name)))
    const domains = data.Communications?.['Internet country code']?.text ?? ''
    for (const [, code] of domains.matchAll(/\.([a-z]{2})\b/g)) {
      if (name !== 'gz.json') factbook.set(code === 'uk' ? 'GB' : code.toUpperCase(), data)
    }
  }
}

async function download(url) {
  const response = await fetch(url)
  if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`)
  return response.text()
}
const [pppText, countriesText] = await Promise.all([download(PPP_URL), download(COUNTRIES_URL)])

const ppp = {}
for (const [, code, year, value] of pppText.matchAll(/,([A-Z]{2}),(\d{4}),([\d.eE+-]+)/g)) {
  (ppp[code] ??= {})[year] = Number(value)
}
const dialling = new Map(JSON.parse(countriesText).map(c => [c.cca2, c.idd]))

const gdpRatio = economy => dollars(economy['GDP (official exchange rate)']) / dollars(economy['Real GDP (purchasing power parity)'])
const usRatio = gdpRatio(factbook.get('US').Economy)

// Prices compared with the United States, where 1 is the same
function priceLevel({ code, currency }, economy) {
  if (NO_PRICE_LEVEL.has(code)) return undefined
  if (PRICE_LEVEL_FROM_GDP.has(code)) return gdpRatio(economy) / usRatio
  for (const year of Object.keys(ppp[code] ?? {}).sort((a, b) => b - a)) {
    if (year < 2022) break
    const text = economy['Exchange rates']?.[`Exchange rates ${year}`]?.text
    const rate = currency === 'USD' ? 1 : parseFloat(text?.replace(/,/g, '')) / (EURO_LOCK[code] ?? 1)
    if (rate) return ppp[code][year] / rate
  }
  return undefined
}

function dial(code) {
  if (code === 'VA') return '+39' // reached through Italy
  const { root, suffixes = [] } = dialling.get(code) ?? {}
  return root ? root + (suffixes.length === 1 ? suffixes[0] : '') : undefined
}

function legalSystem(code, text) {
  const legal = LEGAL[code] ?? clean(text ?? '').split(';')[0]
  return legal ? legal[0].toUpperCase() + legal.slice(1) : undefined
}

const basics = {}
for (const country of world) {
  const { code, name } = country
  const data = factbook.get(code)
  if (!data) throw new Error(`No Factbook entry for ${code}`)
  const { Economy: economy = {}, Government: government } = data
  const level = priceLevel(country, economy)
  basics[code] = {
    legal: legalSystem(code, government['Legal system']?.text),
    citizenship: CITIZENSHIP[code],
    left: DRIVES_LEFT.has(code) || undefined,
    dial: dial(code),
    level: level && Number(level.toFixed(3)),
    income: latest(economy['Real GDP per capita'], /\$([\d,]+)/),
    inflation: latest(economy['Inflation rate (consumer prices)'], /(-?[\d.,]+)%/),
    unemployment: latest(economy['Unemployment rate'], /([\d.]+)%/),
    food: Number(economy['Average household expenditures']?.['on food']?.text.match(/([\d.]+)%/)?.[1]) || undefined,
    apostille: APOSTILLE_FROM[code] ?? (APOSTILLE_DISPUTED.has(code) ? 'disputed' : APOSTILLE.has(code) ? 'yes' : undefined),
    govuk: code in GOV_UK ? GOV_UK[code] ?? undefined : slug(name),
  }
}

const lines = Object.entries(basics).map(([code, facts]) => `  "${code}": ${JSON.stringify(facts)}`)
writeFileSync(new URL('../src/data/basics.json', import.meta.url), `{\n${lines.join(',\n')}\n}\n`)
const count = key => Object.values(basics).filter(b => b[key] !== undefined).length
console.log(`${lines.length} countries. ${['legal', 'dial', 'level', 'income', 'apostille', 'govuk'].map(k => `${k}: ${count(k)}`).join(', ')}`)
