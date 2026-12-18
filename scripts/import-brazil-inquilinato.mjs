// Imports Lei do Inquilinato (Lei 8.245/1991) from Planalto's compiled page.
//   node scripts/import-brazil-inquilinato.mjs              download and write src/data/brazil/leiInquilinato.json
//   node scripts/import-brazil-inquilinato.mjs --pages DIR  also keep the downloaded page and parser notes in DIR
// All law text comes from the downloaded page. Nothing is written or corrected here.
// Struck-through (replaced) text is dropped; articles the page marks "(Revogado)" are kept with revoked: true.
import { writeFileSync, mkdirSync } from 'fs'
import { join, dirname } from 'path'
import { fileURLToPath } from 'url'
import { toLines, parseArticles, toEntry } from './import-brazil.mjs'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const URL_ = 'https://www.planalto.gov.br/ccivil_03/leis/l8245compilado.htm'

const res = await fetch(URL_, { headers: { 'User-Agent': 'Mozilla/5.0 (compatible; law-import-script)' } })
if (!res.ok) throw new Error(`${URL_}: HTTP ${res.status}`)
const bytes = Buffer.from(await res.arrayBuffer())
if (bytes.length < 50_000) throw new Error(`${URL_}: only ${bytes.length} bytes, not the full law`)

const notes = []
const { main, adct } = parseArticles(toLines(new TextDecoder('windows-1252').decode(bytes)), m => notes.push(m))
if (adct.length) throw new Error('unexpected transitional provisions in Lei 8.245')

const articles = main.map(a => toEntry(a, `li_${a.base}${a.suffix ? '_' + a.suffix : ''}`, a.number))
const ids = new Set(articles.map(a => a.id))
if (ids.size !== articles.length) throw new Error('duplicate article ids')

const keep = process.argv.includes('--pages') ? process.argv[process.argv.indexOf('--pages') + 1] : null
if (keep) {
  mkdirSync(keep, { recursive: true })
  writeFileSync(join(keep, 'leiInquilinato.htm'), bytes)
  writeFileSync(join(keep, 'leiInquilinato.log'), notes.join('\n'))
}

const file = join(root, 'src/data/brazil/leiInquilinato.json')
writeFileSync(file, JSON.stringify({
  country: 'BR', code: 'leiInquilinato', displayName: 'Lei do Inquilinato', color: '#D69E2E',
  sourceUrl: URL_, importedAt: new Date().toISOString().slice(0, 10), articles,
}, null, 2) + '\n')
console.log(`leiInquilinato: ${articles.length} articles (${articles.filter(a => a.revoked).length} revoked, ${articles.filter(a => a.vetoed).length} vetoed)`)
if (notes.length) console.log(`${notes.length} parser notes:\n` + notes.slice(0, 20).join('\n'))
