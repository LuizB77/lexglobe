// Rebuilds src/data/usa/title8Immigration.json from the official U.S. Code XML
// (Office of the Law Revision Counsel, uscode.house.gov).
//
//   node scripts/import-usa-title8.mjs                      # download the default release point
//   node scripts/import-usa-title8.mjs --release 119-154    # a specific release point (Public Law 119-154)
//   node scripts/import-usa-title8.mjs --xml path/usc08.xml # use a file already on disk
//
// One article per section. Statute text only: editorial notes, source credits
// (amendment history) and the table of contents are dropped. Repealed, omitted
// and transferred sections get a bracketed marker and `revoked: true`; no text
// is written for them.
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from 'fs'
import { join, dirname } from 'path'
import { tmpdir } from 'os'
import { fileURLToPath } from 'url'
import { execFileSync } from 'child_process'

const __dirname = dirname(fileURLToPath(import.meta.url))
const OUT = join(__dirname, '..', 'src', 'data', 'usa', 'title8Immigration.json')
const DEFAULT_RELEASE = '119-154'

const args = process.argv.slice(2)
const arg = name => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined }

// ─── XML ─────────────────────────────────────────────────────────────────────

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' }
const decode = s => s.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (m, e) => {
  if (e[0] === '#') return String.fromCodePoint(e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10))
  return e in ENTITIES ? ENTITIES[e] : m
})

// Small tree parser: the USLM files are well formed and use no CDATA
function parseXml(xml) {
  const root = { name: '#root', attrs: {}, children: [] }
  const stack = [root]
  const re = /<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<(\/?)([\w:.-]+)((?:\s+[\w:.-]+="[^"]*")*)\s*(\/?)>|([^<]+)/g
  let m
  while ((m = re.exec(xml))) {
    if (m[5] !== undefined) { stack.at(-1).children.push(decode(m[5])); continue }
    if (!m[2]) continue
    if (m[1]) { stack.pop(); continue }
    const attrs = {}
    for (const a of m[3].matchAll(/([\w:.-]+)="([^"]*)"/g)) attrs[a[1]] = decode(a[2])
    const node = { name: m[2], attrs, children: [] }
    stack.at(-1).children.push(node)
    if (!m[4]) stack.push(node)
  }
  return root
}

const isEl = n => typeof n !== 'string'
const kids = (n, name) => n.children.filter(c => isEl(c) && c.name === name)
const plain = n => n.children.map(c => (isEl(c) ? plain(c) : c)).join('')
const clean = s => s.replace(/\s+/g, ' ').trim()

// ─── Statute text ────────────────────────────────────────────────────────────

// `sup` holds footnote markers
const SKIP = new Set(['notes', 'note', 'sourceCredit', 'toc', 'meta', 'sup'])
const BLOCK = new Set(['subsection', 'paragraph', 'subparagraph', 'clause', 'subclause', 'item', 'subitem', 'subsubitem',
  'chapeau', 'continuation', 'p', 'level', 'tr', 'signature'])

function sectionText(section) {
  const lines = ['']
  const brk = () => { if (lines.at(-1) !== '') lines.push('') }
  const walk = node => {
    for (const c of node.children) {
      if (!isEl(c)) { lines[lines.length - 1] += c; continue }
      if (SKIP.has(c.name)) continue
      // The section's own number and heading are carried by the article fields
      if (node === section && (c.name === 'num' || c.name === 'heading')) continue
      // A repealed or omitted subsection keeps its number and a marker; the
      // citation of the Act that repealed it is amendment history
      if (c.attrs.status && c.name !== 'section') {
        const word = plain(c).replace(/^[\s“\[]*\([^)]*\)\s*/, '').match(/^\s*(Repealed|Omitted|Transferred)\b/i)
        if (word) {
          const num = clean(plain(kids(c, 'num')[0] || { children: [] })).replace(/[“\[\]]/g, '')
          brk()
          lines[lines.length - 1] += `${num} [${word[1][0].toUpperCase()}${word[1].slice(1).toLowerCase()}]`
          brk()
          continue
        }
      }
      if (c.name === 'num') { lines[lines.length - 1] += `${plain(c)} `; continue }
      if (c.name === 'heading') { lines[lines.length - 1] += `${plain(c)} `; continue }
      const block = BLOCK.has(c.name)
      if (block) brk()
      walk(c)
      if (block) brk()
    }
  }
  walk(section)
  return lines.map(clean).filter(Boolean)
    // "(c) Repealed. Pub. L. ..." -> "(c) [Repealed]": drop the repealing Act
    .map(l => l.replace(/^((?:\([^)]*\)\s*,?\s*)+)(Repealed|Omitted|Transferred)\.\s.*$/, '$1[$2]'))
    .join('\n')
    // "[(a) Repealed. Pub. L. ...]" -> "[(a) Repealed]": drop the repealing Act
    .replace(/(\[\([^)]*\)\s*(?:Repealed|Omitted|Transferred))\.[^\]]*\]/g, '$1]')
}

const STOP = new Set(['and', 'the', 'for', 'with', 'from', 'that', 'this', 'any', 'such', 'shall', 'not', 'are', 'its', 'into', 'than', 'other', 'under', 'upon', 'who', 'may'])
const tagsOf = heading => [...new Set(heading.toLowerCase().match(/[a-z]{4,}/g) || [])].filter(w => !STOP.has(w)).slice(0, 5)

// Official numbers can be ranges ("1 to 18"), lists ("31, 32") and use en dashes
const numberOf = raw => clean(raw).replace(/[\u2013\u2014]/g, '-')
const idOf = number => `t8_${number.replace(/\s+to\s+/g, '_to_').replace(/,\s*/g, '_').replace(/\s+/g, '')}`

// api/claude.js accepts at most 30,000 characters per article and 150,000 per
// request, so a longer section is cut at subsection boundaries into parts
const MAX_PART = 25_000
function splitText(text) {
  if (text.length <= MAX_PART) return [text]
  const lines = text.split('\n')
  const parts = []
  let cur = []
  let len = 0
  const flush = at => { parts.push(cur.slice(0, at).join('\n')); cur = cur.slice(at); len = cur.reduce((n, l) => n + l.length + 1, 0) }
  for (const line of lines) {
    if (len + line.length + 1 > MAX_PART && cur.length) {
      let at = cur.length
      let size = 0
      for (let i = 0; i < cur.length; i++) {
        if (size >= MAX_PART * 0.4 && /^\([a-z]{1,2}\)\s/.test(cur[i])) at = i
        size += cur[i].length + 1
      }
      flush(at)
    }
    cur.push(line)
    len += line.length + 1
  }
  if (cur.length) parts.push(cur.join('\n'))
  return parts
}

function build(xml) {
  const doc = parseXml(xml)
  const sections = []
  const find = (node, inside) => {
    for (const c of node.children) {
      if (!isEl(c)) continue
      if (c.name === 'section' && !inside) { sections.push(c); continue }
      // sections quoted inside notes are not sections of the title
      find(c, inside || c.name === 'notes' || c.name === 'quotedContent')
    }
  }
  find(doc, false)

  const meta = {
    release: clean(plain(doc.children.find(isEl).children.find(c => isEl(c) && c.name === 'meta').children
      .find(c => isEl(c) && c.name === 'docPublicationName'))).replace(/^Online@/, ''),
    created: clean(plain(doc.children.find(isEl).children.find(c => isEl(c) && c.name === 'meta').children
      .find(c => isEl(c) && c.name === 'dcterms:created'))),
  }

  const articles = []
  const seen = new Set()
  for (const s of sections) {
    const number = numberOf(plain(kids(s, 'num')[0]).replace(/^§+\s*/, '').replace(/\.$/, ''))
    const status = s.attrs.status
    let heading = clean(plain(kids(s, 'heading')[0] || { children: [] })).replace(/\.$/, '')
    // A repealed section's heading carries the repealing Act: keep only the marker
    if (status) heading = heading.match(/^(Repealed or Omitted|Repealed|Omitted|Transferred)\b/i)?.[1] ?? status[0].toUpperCase() + status.slice(1)
    const id = idOf(number)
    if (seen.has(id)) throw new Error(`Duplicate id ${id}`)
    seen.add(id)
    const text = status ? `[${heading || status}]` : sectionText(s)
    if (!text) throw new Error(`Empty text for section ${number}`)
    const parts = splitText(text)
    parts.forEach((part, i) => {
      const article = {
        id: i ? `${id}_p${i + 1}` : id,
        number,
        title: `Section ${number} - ${heading}${parts.length > 1 ? ` (part ${i + 1} of ${parts.length})` : ''}`,
        text: part,
        tags: tagsOf(heading),
        relatedArticles: [],
      }
      if (status) article.revoked = true
      articles.push(article)
    })
  }
  return { articles, meta }
}

// ─── Main ────────────────────────────────────────────────────────────────────

// The download page states the latest release point: "current through Public Law 119-154"
async function latestRelease() {
  try {
    const html = await (await fetch('https://uscode.house.gov/download/download.shtml', { headers: { 'User-Agent': 'Mozilla/5.0' } })).text()
    const m = html.match(/current through Public Law (\d+-\d+)/i)
    if (m) return m[1]
  } catch { /* fall through */ }
  console.warn(`Could not read the latest release point; using ${DEFAULT_RELEASE}`)
  return DEFAULT_RELEASE
}

async function loadXml() {
  const file = arg('--xml')
  if (file) return readFileSync(file, 'utf8')
  const release = arg('--release') ?? await latestRelease()
  const [congress, law] = release.split('-')
  const url = `https://uscode.house.gov/download/releasepoints/us/pl/${congress}/${law}/xml_usc08@${release}.zip`
  console.log(`Downloading ${url}`)
  const res = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' } })
  if (!res.ok || !(res.headers.get('content-type') || '').includes('zip')) throw new Error(`HTTP ${res.status} ${res.headers.get('content-type')} for ${url}`)
  const dir = mkdtempSync(join(tmpdir(), 'usc08-'))
  try {
    const zip = join(dir, 'usc08.zip')
    writeFileSync(zip, Buffer.from(await res.arrayBuffer()))
    return execFileSync('unzip', ['-p', zip, 'usc08.xml'], { maxBuffer: 256 * 1024 * 1024 }).toString('utf8')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

const { articles, meta } = build(await loadXml())
const data = {
  country: 'US',
  code: 'title8Immigration',
  displayName: 'Title 8 — Immigration',
  color: '#2C7A7B',
  articles,
}
writeFileSync(OUT, JSON.stringify(data, null, 2) + '\n')

const live = articles.filter(a => !a.revoked)
const sectionsCount = new Set(articles.map(a => a.number)).size
const longest = live.reduce((a, b) => (b.text.length > a.text.length ? b : a))
console.log(`Release point ${meta.release} (generated ${meta.created})`)
console.log(`${sectionsCount} sections -> ${articles.length} articles written (${live.length} with text, ${articles.length - live.length} repealed/omitted/transferred)`)
console.log(`Longest article: Section ${longest.number}, ${longest.text.length} chars (limit 30,000)`)
