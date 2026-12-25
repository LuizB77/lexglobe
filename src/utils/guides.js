import world from '../data/world.json'

// Guides are plain data files. Each one is only downloaded when it is opened.
const countryFiles = import.meta.glob('../data/guides/countries/*.json', { import: 'default' })
const routeFiles = import.meta.glob('../data/guides/routes/*.json', { import: 'default' })
const entryFiles = import.meta.glob('../data/entry/*.json', { import: 'default' })

const countryPath = code => `../data/guides/countries/${code}.json`
const routePath = (from, to) => `../data/guides/routes/${from}-${to}.json`

// These four open the law library; every other country opens its guide
export const LIBRARY_CODES = ['BR', 'PT', 'ES', 'US']

export const WORLD = [...world].sort((a, b) => a.name.localeCompare(b.name, 'en'))

const byCode = new Map(world.map(c => [c.code, c]))
export const getCountry = code => byCode.get(code) || null

// "the Netherlands", but "Kenya"
const WITH_ARTICLE = new Set(['AE', 'BS', 'CD', 'CF', 'DO', 'GB', 'GM', 'KM', 'MH', 'MV', 'NL', 'PH', 'SB', 'SC', 'US'])
export const inSentence = country => (WITH_ARTICLE.has(country.code) ? `the ${country.name}` : country.name)

export const hasGuide = code => countryPath(code) in countryFiles
// How much detail a country has, used wherever countries are listed
export const LEVELS = {
  library: 'Law library and guide',
  full: 'Full guide',
  basic: 'Basic guide',
}
export const levelOf = code => (LIBRARY_CODES.includes(code) ? 'library' : hasGuide(code) ? 'full' : 'basic')

export const hasRoute = (from, to) => routePath(from, to) in routeFiles

// The routes researched for Brazilians also serve other passports, without the parts only for Brazilians
const HOME = 'BR'
const forAnyone = list => list?.filter(item => !item.brazilOnly)

// Every pair gets a guide: the researched files where they exist, public data for the rest
export async function loadGuide(from, to) {
  const load = path => countryFiles[path]?.() ?? routeFiles[path]?.()
  const [country, route, shared, entry, { buildBasicGuide }] = await Promise.all([
    load(countryPath(to)),
    load(routePath(from, to)),
    load(routePath(HOME, to)),
    entryFiles[`../data/entry/${to}.json`](),
    import('./basicGuide'),
  ])
  const stay = { paths: forAnyone(shared?.visa?.paths), steps: forAnyone(shared?.steps), ...country?.stay }
  const basic = buildBasicGuide(getCountry(from), getCountry(to), getCountry('US'), entry, stay)
  return { country: country || null, route: route || null, basic }
}

// Position of a flag in public/flags/all.webp, which follows the order of world.json
export const flagIndex = code => world.findIndex(c => c.code === code)
export const FLAG_COLUMNS = 15
export const FLAG_ROWS = Math.ceil(world.length / FLAG_COLUMNS)
