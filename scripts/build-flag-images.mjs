// Draws the flag images used by the site, from the flag-icons package:
//   public/flags/BR.webp   one flag per country, for the globe
//   public/flags/all.webp  all flags in one grid, in the order of src/data/world.json
//
// Run with: npm run build:flags
// Set CHROME_PATH if puppeteer has not downloaded its own browser.
import { readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import puppeteer from 'puppeteer'

const require = createRequire(import.meta.url)
const root = new URL('../', import.meta.url)
const countries = JSON.parse(readFileSync(new URL('src/data/world.json', root)))

const flags = countries.map(c => {
  const svg = readFileSync(require.resolve(`flag-icons/flags/4x3/${c.code.toLowerCase()}.svg`))
  return [c.code, `data:image/svg+xml;base64,${svg.toString('base64')}`]
})

// Runs in the browser
async function draw(flags) {
  const canvas = (width, height) => Object.assign(document.createElement('canvas'), { width, height })
  const [columns, w, h] = [15, 96, 72]
  const grid = canvas(columns * w, Math.ceil(flags.length / columns) * h)
  const files = []
  for (const [i, [code, src]] of flags.entries()) {
    const image = new Image()
    image.src = src
    await image.decode()
    const flag = canvas(640, 480)
    flag.getContext('2d').drawImage(image, 0, 0, 640, 480)
    files.push([`${code}.webp`, flag.toDataURL('image/webp', 0.86)])
    grid.getContext('2d').drawImage(image, (i % columns) * w, Math.floor(i / columns) * h, w, h)
  }
  return [...files, ['all.webp', grid.toDataURL('image/webp', 0.9)]]
}

const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH, args: ['--no-sandbox'] })
try {
  const page = await browser.newPage()
  const files = await page.evaluate(draw, flags)
  let total = 0
  for (const [name, url] of files) {
    const bytes = Buffer.from(url.split(',')[1], 'base64')
    writeFileSync(new URL(`public/flags/${name}`, root), bytes)
    total += bytes.length
  }
  console.log(`${files.length} images, ${Math.round(total / 1024)} KB`)
} finally {
  await browser.close()
}
