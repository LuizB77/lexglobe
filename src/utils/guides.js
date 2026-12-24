import world from '../data/world.json'

// Guides are plain data files. Each one is only downloaded when it is opened.
const countryFiles = import.meta.glob('../data/guides/countries/*.json', { import: 'default' })
const routeFiles = import.meta.glob('../data/guides/routes/*.json', { import: 'default' })

const countryPath = code => `../data/guides/countries/${code}.json`
const routePath = (from, to) => `../data/guides/routes/${from}-${to}.json`

// These four open the law library; every other country opens its guide
export const LIBRARY_CODES = ['BR', 'PT', 'ES', 'US']

export const WORLD = [...world].sort((a, b) => a.name.localeCompare(b.name, 'en'))

const byCode = new Map(world.map(c => [c.code, c]))
export const getCountry = code => byCode.get(code) || null

export const hasGuide = code => countryPath(code) in countryFiles
export const hasRoute = (from, to) => routePath(from, to) in routeFiles
export const GUIDE_COUNTRIES = WORLD.filter(c => hasGuide(c.code))

// Passports that have a written route into this country
export const passportsFor = to => WORLD.filter(c => hasRoute(c.code, to))

export async function loadGuide(from, to) {
  const [country, route] = await Promise.all([
    countryFiles[countryPath(to)]?.(),
    routeFiles[routePath(from, to)]?.(),
  ])
  return { country: country || null, route: route || null }
}

// Position of a flag in public/flags/all.webp, which follows the order of world.json
export const flagIndex = code => world.findIndex(c => c.code === code)
export const FLAG_COLUMNS = 15
export const FLAG_ROWS = Math.ceil(world.length / FLAG_COLUMNS)
