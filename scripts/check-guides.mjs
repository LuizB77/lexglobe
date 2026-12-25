// Checks every file in src/data/guides against the shape the site expects.
// Run with: npm run check:guides
import { existsSync, readFileSync, readdirSync } from 'node:fs'

const root = new URL('../src/data/', import.meta.url)
const codes = new Set(JSON.parse(readFileSync(new URL('world.json', root))).map(c => c.code))
const STAGES = ['Before you leave', 'On arrival', 'First 90 days', 'Ongoing']
const MAX_WORDS = 60

const problems = []
let file
const expect = (ok, message) => { if (!ok) problems.push(`${file}: ${message}`) }

const filled = v => typeof v === 'string' && v.trim().length > 0
const isPrice = v => v === null || (typeof v === 'number' && Number.isFinite(v) && v > 0)

function checkUrl(url, where) {
  expect(filled(url) && URL.canParse(url) && new URL(url).protocol === 'https:', `${where} needs an https source`)
}

function checkText(entry, where, fields) {
  for (const field of fields) expect(filled(entry?.[field]), `${where} is missing "${field}"`)
  expect((entry?.text ?? '').split(/\s+/).length <= MAX_WORDS, `${where} is longer than ${MAX_WORDS} words`)
  checkUrl(entry?.url, where)
}

function checkList(list, name, key, check) {
  expect(Array.isArray(list) && list.length > 0, `"${name}" must be a list with at least one entry`)
  if (!Array.isArray(list)) return
  expect(new Set(list.map(x => x[key])).size === list.length, `"${name}" repeats a "${key}"`)
  list.forEach((entry, i) => check(entry, `${name}[${i}] ${entry[key] ?? ''}`.trim()))
}

function checkUpdated({ updated }) {
  expect(/^\d{4}-\d{2}-\d{2}$/.test(updated ?? '') && !Number.isNaN(Date.parse(updated)), '"updated" must be a date like 2026-12-24')
}

function checkCountry(guide) {
  checkUpdated(guide)
  expect(guide.rules || guide.costs, 'needs "rules" or "costs"')
  if (guide.rules) checkList(guide.rules, 'rules', 'topic', (r, where) => checkText(r, where, ['topic', 'text']))
  if (guide.stay) checkStay(guide.stay)
  if (!guide.costs) return
  const { costs } = guide
  checkList(costs.cities, 'cities', 'name', (city, where) => {
    expect(filled(city.name), `${where} is missing "name"`)
    for (const field of ['studio', 'one', 'three', 'pay']) expect(isPrice(city[field]), `${where} "${field}" must be a number above 0, or null`)
  })
  for (const field of ['food', 'utilities', 'transport', 'per_usd']) expect(isPrice(costs[field]) || (field === 'transport' && costs[field] === 0),
    `costs "${field}" must be a number above 0, or null`)
  checkList(costs.sources, 'sources', 'what', (s, where) => {
    expect(filled(s.what), `${where} is missing "what"`)
    checkUrl(s.url, where)
  })
}

function checkStay({ paths, steps }) {
  if (paths) checkList(paths, 'paths', 'name', (p, where) => checkText(p, where, ['name', 'who', 'text']))
  if (!steps) return
  checkList(steps, 'steps', 'title', (s, where) => {
    checkText(s, where, ['title', 'text'])
    expect(STAGES.includes(s.stage), `${where} has an unknown stage "${s.stage}"`)
  })
}

function checkRoute(guide) {
  checkUpdated(guide)
  expect(guide.visa || guide.steps, 'needs "visa" or "steps"')
  if (guide.visa) checkText(guide.visa.entry, 'visa entry', ['text'])
  checkStay({ paths: guide.visa?.paths, steps: guide.steps })
}

const counts = {}
for (const [folder, check] of [['countries', checkCountry], ['routes', checkRoute]]) {
  const files = readdirSync(new URL(`guides/${folder}/`, root)).filter(name => name.endsWith('.json'))
  counts[folder] = files.length
  for (const name of files) {
    file = `${folder}/${name}`
    const parts = name.replace('.json', '').split('-')
    expect(parts.length === (folder === 'routes' ? 2 : 1) && parts.every(c => codes.has(c)), 'file name must use country codes from world.json')
    if (folder === 'routes') {
      expect(parts[0] !== parts[1], 'a route needs two different countries')
      expect(existsSync(new URL(`guides/countries/${parts[1]}.json`, root)), `needs countries/${parts[1]}.json as well`)
    }
    try {
      check(JSON.parse(readFileSync(new URL(`guides/${folder}/${name}`, root))))
    } catch (error) {
      problems.push(`${file}: ${error.message}`)
    }
  }
}

// Basic guides are built from these two files, for every pair of countries
file = 'basics.json'
const basics = JSON.parse(readFileSync(new URL(file, root)))
for (const code of codes) {
  expect(basics[code], `has no entry for ${code}`)
  expect(filled(basics[code]?.dial), `${code} has no dialling code`)
}

// The visit rule for every pair, built by scripts/build-entry-rules.mjs
const NEEDS = ['visa-free', 'freedom-of-movement', 'eta', 'evisa', 'visa-on-arrival', 'embassy-visa', 'visa-required', 'travel-permit', 'banned', 'unconfirmed']
for (const code of codes) {
  file = `entry/${code}.json`
  const { rules, border = [], forms = [] } = JSON.parse(readFileSync(new URL(file, root)))
  const passports = rules.flatMap(rule => rule.for)
  expect(passports.length === codes.size - 1 && new Set(passports).size === passports.length && !passports.includes(code), 'needs one rule for every other passport')
  for (const rule of rules) {
    expect(NEEDS.includes(rule.need), `has an unknown rule "${rule.need}"`)
    if (rule.url) checkUrl(rule.url, rule.need)
  }
  for (const item of [...border, ...forms]) checkText(item, item.title, ['title', 'text'])
}

file = 'agreements.json'
for (const [i, agreement] of JSON.parse(readFileSync(new URL(file, root))).entries()) {
  const where = `[${i}] ${agreement.name ?? ''}`
  checkText(agreement, where, ['name', 'text'])
  for (const side of ['from', 'to']) {
    expect(agreement[side]?.length > 0 && agreement[side].every(c => codes.has(c)), `${where} "${side}" must list country codes from world.json`)
  }
}

if (problems.length) {
  console.error(problems.join('\n'))
  process.exit(1)
}
console.log(`${counts.countries} country guides and ${counts.routes} routes are valid. All ${codes.size} countries have a basic guide.`)
