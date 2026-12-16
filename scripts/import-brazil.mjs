// Imports Brazil's six federal codes from Planalto's compiled pages.
//   node scripts/import-brazil.mjs              download and write src/data/brazil
//   node scripts/import-brazil.mjs --pages DIR  keep the downloaded pages in DIR
// All law text comes from the downloaded page. Nothing is written or corrected here.
import { readFileSync, writeFileSync, mkdirSync } from 'fs'
import { join, dirname } from 'path'
import { fileURLToPath } from 'url'
import { parse } from 'parse5'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const BASE = 'https://www.planalto.gov.br/ccivil_03/'

const CODES = [
  { key: 'constituicao', prefix: 'cf', join: '-', page: 'constituicao/ConstituicaoCompilado.htm' },
  { key: 'codigoPenal', prefix: 'cp', join: '_', page: 'decreto-lei/Del2848compilado.htm' },
  { key: 'codigoCivil', prefix: 'cc', join: '_', page: 'leis/2002/L10406compilada.htm' },
  { key: 'clt', prefix: 'clt', join: '_', page: 'decreto-lei/Del5452compilado.htm' },
  { key: 'eca', prefix: 'eca', join: '-', page: 'leis/L8069compilado.htm' },
  { key: 'cdc', prefix: 'cdc', join: '_', page: 'leis/L8078compilado.htm' },
]

async function download(page) {
  const url = BASE + page
  const res = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0 (compatible; law-import-script)' } })
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`)
  const bytes = Buffer.from(await res.arrayBuffer())
  if (bytes.length < 50_000) throw new Error(`${url}: only ${bytes.length} bytes, not the full law`)
  return { url, bytes }
}

// ---- HTML to lines ----

const BLOCKS = new Set(['p', 'div', 'blockquote', 'br', 'tr', 'table', 'center', 'li', 'ul', 'ol', 'hr', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'body'])
const SKIPPED = new Set(['script', 'style', 'head', 'strike', 's', 'del'])

const hasBreak = node => node.nodeName === 'br' || (node.childNodes || []).some(hasBreak)

const textOf = node => node.nodeName === '#text' ? node.value : (node.childNodes || []).map(textOf).join('')

// One line per paragraph, without struck-through (replaced) text
export function toLines(html) {
  const lines = []
  let parts = []
  const flush = () => {
    const text = parts.map(p => p.text).join('').replace(/[\s ­​]+/g, ' ').trim()
    if (text) {
      const count = list => list.reduce((n, p) => n + p.text.replace(/\s/g, '').length, 0)
      const total = count(parts)
      lines.push({
        text,
        bold: count(parts.filter(p => p.bold)) >= total * 0.9,
        centered: count(parts.filter(p => p.centered)) >= total * 0.9,
        row: parts.some(p => p.row),
      })
    }
    parts = []
  }
  const walk = (node, style) => {
    if (node.nodeName === '#text') {
      parts.push({ text: node.value.replace(/[\r\n]+/g, ' '), ...style })
      return
    }
    const tag = node.nodeName
    const attrs = Object.fromEntries((node.attrs || []).map(a => [a.name, a.value.toLowerCase()]))
    if (SKIPPED.has(tag) || /line-through/.test(attrs.style || '')) {
      // Struck-through text can hold the line break between two articles
      if (hasBreak(node)) flush()
      return
    }
    if (tag === 'table' && !/CAP[ÍI]TULO|T[ÍI]TULO|Se[çc][ãa]o/i.test(textOf(node))) style = { ...style, row: true }
    // A table of figures is read row by row
    const isBlock = BLOCKS.has(tag) || tag === 'td'
    const breaks = style.row ? tag === 'tr' || tag === 'table' : isBlock
    const next = {
      ...style,
      bold: style.bold || tag === 'b' || tag === 'strong',
      centered: style.centered || tag === 'center' || attrs.align === 'center' || /text-align:\s*center/.test(attrs.style || ''),
    }
    if (breaks) flush()
    for (const child of node.childNodes || []) walk(child, next)
    if (breaks) flush()
    else if (style.row && isBlock) parts.push({ text: ' ', ...next })
  }
  walk(parse(html), { bold: false, centered: false })
  flush()
  return lines
}

// ---- lines to articles ----

// A real article heading: "Art." with a capital A at the start of a paragraph
const NUMBER = String.raw`(\d{1,3}(?:\.\d{3})+|\d+)(?:\s?[º°]|\s?o(?![\p{L}]))?(?:\s?[-–]([A-Z](?:-[A-Z])?)(?![\p{L}\p{N}]))?`
const ARTICLE = new RegExp(String.raw`^Art(?![\p{L}])[.\s]*${NUMBER}(?=$|[\s.\-–—(:])`, 'u')
// "Arts. 224 a 226. (Revogados ...)" stands for several revoked articles
const RANGE = /^Arts?[.\s]*(\d[\d.]*?)\s*[º.]?\s+(a|e)\s+(\d[\d.]*\d)/u // e.g. "Art. 1.620. a 1.629."

const DIVISION = /^(PARTE|LIVRO|T[ÍI]TULO|CAP[ÍI]TULO|SE[ÇC][ÃA]O|SUBSE[ÇC][ÃA]O|Parte|Livro|T[íi]tulo|Cap[íi]tulo|Se[çc][ãa]o|Subse[çc][ãa]o)(\s+([IVXLC]+|[ÚU]nic[oa]|[ÚU]NIC[OA]|GERAL|ESPECIAL|Geral|Especial|COMPLEMENTAR))?\b/u
const ADCT = /^ATO DAS DISPOSIÇÕES CONSTITUCIONAIS TRANSITÓRIAS/i
const SIGNATURE = /^(Brasília|Rio de Janeiro)\s*,\s*(em )?\d{1,2}.{0,40}\d{4}/u
const FOOTER = /^(Este texto não substitui|\*+$|Vigência$)/i

// Items such as "§ 2º" or "VI - (Revogado)" belong to an article, whatever their case
const ITEM = /^(§|Parágrafo|Pena\s*[-–—:]|[IVXL]+\s*[-–—.]|[a-z]\))/u
const isUpperCase = text => text === text.toUpperCase() && (text.match(/\p{Lu}/gu)?.length ?? 0) >= 4
const isStructural = line => !line.row && !ITEM.test(line.text) && (line.centered || DIVISION.test(line.text) || isUpperCase(line.text.replace(/\([^)]*\)/g, '')))
const isNote = text => /^\(.*\)\.?$/.test(text)
const withoutNotes = text => text.replace(/\s*\([^)]*\)/g, '').trim()
// The small heading above an article, such as "Roubo"
const isRubric = line => !line.row && !isStructural(line)
  && !ITEM.test(line.text) && !/^\d/.test(line.text)
  && (line.bold || (withoutNotes(line.text).length <= 90 && !/[.;:,]$/.test(withoutNotes(line.text))))
  && line.text.length <= 200

const plain = number => Number(number.replace(/\./g, ''))
// Sorts 359 < 359-A < 359-M < 359-M-A < 359-N
// The chapter and section each article sits under, e.g. "Das Férias Anuais"
const LEVELS = ['parte', 'livro', 'titulo', 'capitulo', 'secao', 'subsecao']
const CHAPTER = LEVELS.indexOf('capitulo')
const levelOf = text => LEVELS.indexOf(text.match(/^\p{L}+/u)?.[0].normalize('NFD').replace(/\p{M}/gu, '').toLowerCase())

function trackHeadings() {
  let open = [] // divisions we are inside, outermost first
  let naming = null // the division whose name lines are still coming
  return {
    reset() { open = []; naming = null },
    read(line) {
      const level = isStructural(line) ? levelOf(line.text) : -1
      if (level >= 0) {
        naming = { level, names: [] }
        open = [...open.filter(d => d.level < level), naming]
        // "CAPÍTULO IV - DAS FÉRIAS" carries its name on the same line
        const rest = withoutNotes(line.text.replace(/^\p{L}+\s*([IVXLC]+(-[A-Z])?\b|[ÚU]nic[oa])?[\s\-–—.]*/iu, ''))
        if (rest) naming.names.push(rest)
      } else if (naming && isStructural(line)) {
        if (withoutNotes(line.text) && !isNote(line.text)) naming.names.push(withoutNotes(line.text))
      } else naming = null
    },
    current() {
      const name = list => list.flatMap(d => d.names).join(' - ')
      return {
        chapter: name(open.filter(d => d.level === CHAPTER)),
        section: name(open.filter(d => d.level > CHAPTER)),
      }
    },
  }
}

const order = (base, suffix = '') => {
  const [a = 0, b = 0] = suffix.split('-').filter(Boolean).map(letter => letter.charCodeAt(0) - 64)
  return base * 10_000 + a * 100 + b
}

export function parseArticles(lines, log = () => {}) {
  let main = []
  const adct = []
  let section = main
  let current = null
  let pending = [] // lines that may be the next article's heading, or part of this one
  let ended = false
  let last = 0
  const headings = trackHeadings()

  const keepPending = () => {
    if (current) current.lines.push(...pending.map(l => l.text))
    pending = []
  }
  const close = () => {
    current = null
    pending = []
  }
  const start = (base, suffix, firstLine) => {
    const rubric = pending.map(l => l.text).filter(t => !isNote(t))
    pending = []
    current = { base, suffix, number: suffix ? `${base}-${suffix}` : String(base), rubric: rubric.join(' '), lines: [firstLine], ...headings.current() }
    section.push(current)
    last = order(base, suffix)
  }

  for (const line of lines) {
    const { text } = line
    if (ADCT.test(text) && main.length > 100) {
      close()
      section = adct
      ended = false
      headings.reset()
      last = 0
      continue
    }
    if (ended) continue
    headings.read(line)

    const range = text.match(RANGE)
    if (range && order(plain(range[1])) > last && /Revogad/i.test(text)) {
      const [, from, kind, to] = range
      const numbers = kind === 'e'
        ? [plain(from), plain(to)]
        : Array.from({ length: plain(to) - plain(from) + 1 }, (_, i) => plain(from) + i)
      for (const n of numbers) start(n, undefined, text)
      close()
      continue
    }

    const match = text.match(ARTICLE)
    if (match) {
      const base = plain(match[1])
      const suffix = match[2]
      // The decree that approves a code has its own Art. 1 and 2 before it
      if (base === 1 && !suffix && section === main && main.length && main.length <= 3) {
        main = section = []
        current = null
        last = 0
      }
      const value = order(base, suffix)
      if (value > last && value - last <= 600_000) {
        start(base, suffix, text)
        continue
      }
      log(`not treated as a new article (after ${current?.number}): ${text.slice(0, 90)}`)
    }

    if (!current) {
      if (isRubric(line)) pending.push(line)
      else pending = []
      continue
    }
    if (SIGNATURE.test(text) && section.length > 20) {
      close()
      ended = true
      continue
    }
    if (FOOTER.test(text)) continue
    if (isStructural(line) && !match) {
      // A division title: it belongs to no article
      pending = []
      if (DIVISION.test(text) || line.centered) current.closed = true
      continue
    }
    if (isRubric(line) || (pending.length && isNote(text))) {
      pending.push(line)
      continue
    }
    // A numbered paragraph or item can only belong to the article above it
    if (current.closed && ITEM.test(text)) current.closed = false
    if (current.closed) {
      log(`left out after a division title (after ${current.number}): ${text.slice(0, 90)}`)
      continue
    }
    keepPending()
    current.lines.push(text)
  }
  return { main, adct }
}

// ---- articles to JSON ----

const TITLE_LENGTH = 80
const stripNotes = text => text.replace(/\s*\((?:Redação|Incluíd|Acrescid|Vide|Vigência|Renumerad|Revogad|Regulament|Promulgaç)[^)]*\)/g, '').trim()

function cutAtWord(text) {
  if (text.length <= TITLE_LENGTH) return text
  const cut = text.slice(0, TITLE_LENGTH + 1)
  return cut.slice(0, cut.lastIndexOf(' ')).replace(/[\s,;:.\-–—]+$/, '') + '…'
}

const bodyOf = text => text.replace(RANGE, '').replace(ARTICLE, '').replace(/^[\s.\-–—:]+/, '')

// "Vigência" is a link about when the change took effect, not part of a title
const stripLinks = text => stripNotes(text).replace(/(\s*\b(Vigência|Produção de efeitos?))+[\s.]*$/, '')

function titleFor(article, status) {
  const rubric = stripLinks(article.rubric).replace(/[\s.:]+$/, '')
  if (rubric) return cutAtWord(rubric)
  if (status) return /revogad|suprimid/i.test(status) ? 'Revogado' : 'Vetado'
  const first = stripLinks(bodyOf(article.lines[0])) || bodyOf(article.lines[0])
  return cutAtWord(first.replace(/[.:]+$/, '')) || `Art. ${article.number}`
}

// Same simple keyword tags as before
function tagsFor(text) {
  const words = text.toLowerCase().replace(/[^a-záéíóúâêîôûãõàèìòùç\s]/g, '').split(/\s+/).filter(w => w.length > 5)
  const freq = {}
  words.forEach(w => { freq[w] = (freq[w] || 0) + 1 })
  return Object.entries(freq).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([w]) => w)
}

export function toEntry(article, id, number) {
  const text = article.lines.join('\n')
  const status = bodyOf(article.lines[0]).match(/^\(?\s*(Revogad|Suprimid|VETADO|Vetado)/i)?.[1]
  return {
    id,
    number,
    title: titleFor(article, status),
    text,
    tags: tagsFor(text),
    relatedArticles: [],
    ...(article.chapter && { chapter: article.chapter }),
    ...(article.section && { section: article.section }),
    ...(status && /revogad|suprimid/i.test(status) && { revoked: true }),
    ...(status && /vetad/i.test(status) && { vetoed: true }),
  }
}

async function run() {
  const keep = process.argv.includes('--pages') ? process.argv[process.argv.indexOf('--pages') + 1] : null
  const importedAt = new Date().toISOString().slice(0, 10)
  // Download everything first, so a failure leaves the data untouched
  const pages = []
  for (const code of CODES) pages.push(await download(code.page))

  CODES.forEach((code, i) => {
    const { url, bytes } = pages[i]
    if (keep) {
      mkdirSync(keep, { recursive: true })
      writeFileSync(join(keep, `${code.key}.htm`), bytes)
    }
    const file = join(root, 'src/data/brazil', `${code.key}.json`)
    const old = JSON.parse(readFileSync(file, 'utf8'))
    const oldIds = new Map(old.articles.map(a => [a.number, a.id]))
    const notes = []
    const { main, adct } = parseArticles(toLines(new TextDecoder('windows-1252').decode(bytes)), m => notes.push(m))

    const mainNumbers = new Set(main.map(a => a.number))
    const articles = [
      ...main.map(a => {
        const usual = `${code.prefix}_${a.base}${a.suffix ? code.join + a.suffix : ''}`
        const before = old.articles.filter(o => o.number === a.number).flatMap(o => [o.id, ...(o.aliases || [])])
        const id = before.includes(usual) || !before.length ? usual : before[0]
        const aliases = before.filter(other => other !== id)
        return { ...toEntry(a, id, a.number), ...(aliases.length && { aliases }) }
      }),
      // ADCT numbering starts again at 1, so it gets its own numbers and ids.
      // Where an old id already pointed at an ADCT article, it keeps that id.
      ...adct.map(a => {
        // The old data listed some ADCT articles without the "T-"
        const before = oldIds.get(`T-${a.number}`) || (!mainNumbers.has(a.number) && oldIds.get(a.number))
        return toEntry(a, before || `${code.prefix}_t_${a.number}`, `T-${a.number}`)
      }),
    ]
    const { country, code: key, displayName, color } = old
    writeFileSync(file, JSON.stringify({ country, code: key, displayName, color, sourceUrl: url, importedAt, articles }, null, 2) + '\n')
    console.log(`${code.key}: ${main.length} articles${adct.length ? ` + ${adct.length} ADCT` : ''}`)
    if (keep) writeFileSync(join(keep, `${code.key}.log`), notes.join('\n'))
  })
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await run()
