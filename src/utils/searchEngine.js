import Fuse from 'fuse.js'

const CODE_MAP = {
  constituicaoSP: () => import('../data/brazil-states/sao-paulo/constituicaoSP.json'),
  constituicaoRJ: () => import('../data/brazil-states/rio-de-janeiro/constituicaoRJ.json'),
  constituicao: () => import('../data/brazil/constituicao.json'),
  codigoPenal:  () => import('../data/brazil/codigoPenal.json'),
  codigoCivil:  () => import('../data/brazil/codigoCivil.json'),
  clt:          () => import('../data/brazil/clt.json'),
  eca:          () => import('../data/brazil/eca.json'),
  cdc:          () => import('../data/brazil/cdc.json'),
  leiInquilinato: () => import('../data/brazil/leiInquilinato.json'),
  constituicaoPT:      () => import('../data/portugal/constituicaoPT.json'),
  codigoPenalPT:       () => import('../data/portugal/codigoPenalPT.json'),
  codigoCivilPT:       () => import('../data/portugal/codigoCivilPT.json'),
  codigoTrabalho:      () => import('../data/portugal/codigoTrabalho.json'),
  codigoProcessoPenal: () => import('../data/portugal/codigoProcessoPenal.json'),
  codigoProcessoCivil: () => import('../data/portugal/codigoProcessoCivil.json'),
  codigoComercial:     () => import('../data/portugal/codigoComercial.json'),
  codigoEstrada:       () => import('../data/portugal/codigoEstrada.json'),
  constitucionES:       () => import('../data/spain/constitucionES.json'),
  codigoPenalES:        () => import('../data/spain/codigoPenalES.json'),
  codigoCivilES:        () => import('../data/spain/codigoCivilES.json'),
  estatutoTrabajadores: () => import('../data/spain/estatutoTrabajadores.json'),
  usConstitution:        () => import('../data/usa/usConstitution.json'),
  title18Criminal:       () => import('../data/usa/title18Criminal.json'),
  title42CivilRights:    () => import('../data/usa/title42CivilRights.json'),
  title29Labor:          () => import('../data/usa/title29Labor.json'),
  title26Tax:            () => import('../data/usa/title26Tax.json'),
  title15Commerce:       () => import('../data/usa/title15Commerce.json'),
  title8Immigration:     () => import('../data/usa/title8Immigration.json'),
  title20Education:      () => import('../data/usa/title20Education.json'),
  title31Finance:        () => import('../data/usa/title31Finance.json'),
  title49Transportation: () => import('../data/usa/title49Transportation.json'),
}

const COUNTRY_CODES = {
  BR: ['constituicao', 'codigoPenal', 'codigoCivil', 'clt', 'eca', 'cdc', 'leiInquilinato', 'constituicaoSP', 'constituicaoRJ'],
  PT: [
    'constituicaoPT', 'codigoPenalPT', 'codigoCivilPT', 'codigoTrabalho',
    'codigoProcessoPenal', 'codigoProcessoCivil', 'codigoComercial',
    'codigoEstrada',
  ],
  ES: ['constitucionES', 'codigoPenalES', 'codigoCivilES', 'estatutoTrabajadores'],
  US: [
    'usConstitution', 'title18Criminal', 'title42CivilRights',
    'title29Labor', 'title26Tax', 'title15Commerce',
    'title8Immigration', 'title20Education', 'title31Finance',
    'title49Transportation',
  ],
}

const cache = {}

export async function loadCode(codeKey) {
  if (cache[codeKey]) return cache[codeKey]
  const mod = await CODE_MAP[codeKey]()
  cache[codeKey] = mod.default || mod
  return cache[codeKey]
}

// An article can answer to an id an older copy of the data used
export function findArticle(data, id) {
  return data?.articles?.find(a => a.id === id) || data?.articles?.find(a => a.aliases?.includes(id))
}

export async function loadAllCodes(countryCode) {
  const keys = COUNTRY_CODES[countryCode] || COUNTRY_CODES['BR']
  const results = await Promise.all(keys.map(k => loadCode(k)))
  return keys.reduce((acc, k, i) => {
    acc[k] = results[i]
    return acc
  }, {})
}

const RESULT_LIMIT = 10

// Ignore accents, case and extra spaces
function normalize(value) {
  return (value || '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim()
}

// Normalizing thousands of articles on every keystroke is wasteful, so do it once each
const normalizedCache = new WeakMap()
function normalized(article) {
  let fields = normalizedCache.get(article)
  if (!fields) {
    fields = { title: normalize(article.title), text: normalize(article.text) }
    normalizedCache.set(article, fields)
  }
  return fields
}

// Literal matches, best first: full phrase (title, then text), then every word
function literalMatches(query, entries) {
  const phrase = normalize(query)
  const words = phrase.split(' ')
    .map(w => w.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, ''))
    .filter(Boolean)
  const titlePhrase = []
  const textPhrase = []
  const titleWords = []
  const allWords = []
  if (!words.length) return []

  for (const { source, article } of entries) {
    const { title, text } = normalized(source)
    if (title.includes(phrase)) titlePhrase.push(article)
    else if (text.includes(phrase)) textPhrase.push(article)
    else if (words.every(w => title.includes(w))) titleWords.push(article)
    else if (words.every(w => title.includes(w) || text.includes(w))) allWords.push(article)
  }
  return [...titlePhrase, ...textPhrase, ...titleWords, ...allWords]
}

export async function search(query, countryCode, codeKey = null) {
  if (!query || query.trim().length < 2) return []
  const codes = codeKey && CODE_MAP[codeKey]
    ? { [codeKey]: await loadCode(codeKey) }
    : await loadAllCodes(countryCode)
  const entries = []
  for (const [key, data] of Object.entries(codes)) {
    for (const source of data.articles || []) {
      entries.push({
        source,
        article: { ...source, codeKey: key, codeName: data.displayName, codeColor: data.color },
      })
    }
  }

  const results = new Map()
  const add = article => {
    if (results.size < RESULT_LIMIT) results.set(`${article.codeKey}:${article.id}`, article)
  }

  const exactMatch = entries.find(e => e.source.number === query.trim())
  if (exactMatch) add(exactMatch.article)
  literalMatches(query, entries).forEach(add)

  // Fuzzy matching fills what's left, which covers typos
  if (results.size < RESULT_LIMIT) {
    const fuse = new Fuse(entries.map(e => e.article), {
      keys: [
        { name: 'number', weight: 0.4 },
        { name: 'title', weight: 0.3 },
        { name: 'text', weight: 0.2 },
        { name: 'tags', weight: 0.1 },
      ],
      threshold: 0.4,
      includeScore: true,
    })
    fuse.search(query).forEach(r => add(r.item))
  }
  return [...results.values()]
}
