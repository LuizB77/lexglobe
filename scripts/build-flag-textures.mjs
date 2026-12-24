// Draws the two flag images used by the site, from the flag-icons and
// world-atlas packages:
//   public/textures/flags-4k.webp  every flag cut to its country's shape, laid over the globe
//   public/flags/all.webp          all flags in one grid, in the order of src/data/world.json
//
// Run with: npm run build:flags
// Set CHROME_PATH if puppeteer has not downloaded its own browser.
import { readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { feature } from 'topojson-client'
import puppeteer from 'puppeteer'

const require = createRequire(import.meta.url)
const root = new URL('../', import.meta.url)
const countries = JSON.parse(readFileSync(new URL('src/data/world.json', root)))
const atlas = require('world-atlas/countries-50m.json')

const byId = new Map(countries.filter(c => c.id).map(c => [c.id, c.code]))
const codeOf = f => byId.get(String(f.id ?? '').padStart(3, '0')) ?? (f.properties.name === 'Kosovo' ? 'XK' : null)

const shapes = feature(atlas, atlas.objects.countries).features
  .map(f => ({ code: codeOf(f), polygons: f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates }))
  .filter(s => s.code)

// Countries too small to see get a little flag at their position instead. They are
// marked "small" in world.json, which the globe also uses to make them clickable.
const small = countries.filter(c => c.small)

const flags = countries.map(c => {
  const svg = readFileSync(require.resolve(`flag-icons/flags/4x3/${c.code.toLowerCase()}.svg`))
  return [c.code, `data:image/svg+xml;base64,${svg.toString('base64')}`]
})

// Runs in the browser
async function draw({ shapes, small, flags }) {
  const images = Object.fromEntries(await Promise.all(flags.map(async ([code, src]) => {
    const image = new Image()
    image.src = src
    await image.decode()
    return [code, image]
  })))
  const canvas = (width, height) => Object.assign(document.createElement('canvas'), { width, height })

  const map = canvas(4096, 2048)
  const g = map.getContext('2d')
  const x = lng => ((lng + 180) / 360) * map.width
  const y = lat => ((90 - lat) / 180) * map.height

  // Unrolls outlines that cross the 180° line, so they draw without a stripe
  const unroll = ring => {
    let shift = 0
    return ring.map(([lng, lat], i) => {
      if (i && lng - ring[i - 1][0] > 180) shift -= 360
      if (i && lng - ring[i - 1][0] < -180) shift += 360
      return [lng + shift, lat]
    })
  }
  const boxOf = ring => [
    Math.min(...ring.map(p => p[0])), Math.min(...ring.map(p => p[1])),
    Math.max(...ring.map(p => p[0])), Math.max(...ring.map(p => p[1])),
  ]
  const areaOf = b => (b[2] - b[0]) * (b[3] - b[1])

  // Pieces of a country that lie close together share one flag, so far-away
  // parts such as Alaska or French Guiana get a flag of their own
  function groupsOf(polygons) {
    const groups = []
    const pieces = polygons
      .map(p => p.map(unroll))
      .map(rings => ({ rings, box: boxOf(rings[0]) }))
      .sort((a, b) => areaOf(b.box) - areaOf(a.box))
    for (const piece of pieces) {
      const cx = (piece.box[0] + piece.box[2]) / 2
      const cy = (piece.box[1] + piece.box[3]) / 2
      const near = groups.find(({ box: b }) => {
        const mx = (b[2] - b[0]) * 0.25 + 2
        const my = (b[3] - b[1]) * 0.25 + 2
        return cx > b[0] - mx && cx < b[2] + mx && cy > b[1] - my && cy < b[3] + my
      })
      if (!near) {
        groups.push({ pieces: [piece], box: piece.box })
        continue
      }
      near.pieces.push(piece)
      near.box = [
        Math.min(near.box[0], piece.box[0]), Math.min(near.box[1], piece.box[1]),
        Math.max(near.box[2], piece.box[2]), Math.max(near.box[3], piece.box[3]),
      ]
    }
    return groups
  }

  // Brazil's diamond belongs on the country's visual centre, not the middle of its
  // bounding box. The green field fills the rest of the country.
  const brazilBox = () => {
    const [lng, lat] = [-53, -10]
    const width = 17 / (8.3 / 20)
    const height = width * Math.cos((lat * Math.PI) / 180) * (14 / 20)
    return [lng - width / 2, lat - height / 2, lng + width / 2, lat + height / 2]
  }

  for (const { code, polygons } of shapes) {
    groupsOf(polygons).forEach((group, index) => {
      const brazil = code === 'BR' && index === 0
      const box = brazil ? brazilBox() : group.box
      for (const shift of [-map.width, 0, map.width]) {
        g.save()
        g.beginPath()
        for (const { rings } of group.pieces) {
          for (const ring of rings) {
            ring.forEach(([lng, lat], i) => g[i ? 'lineTo' : 'moveTo'](x(lng) + shift, y(lat)))
            g.closePath()
          }
        }
        g.clip('evenodd')
        if (brazil) {
          g.fillStyle = '#229e45' // the flag's own green
          g.fillRect(0, 0, map.width, map.height)
        }
        g.drawImage(images[code], x(box[0]) + shift, y(box[3]), x(box[2]) - x(box[0]), y(box[1]) - y(box[3]))
        g.restore()
      }
    })
  }

  for (const { code, lat, lng } of small) {
    const [width, height] = [1, 0.75] // degrees
    g.drawImage(images[code], x(lng - width / 2), y(lat + height / 2), x(width) - x(0), y(0) - y(height))
  }

  const [columns, w, h] = [15, 96, 72]
  const grid = canvas(columns * w, Math.ceil(flags.length / columns) * h)
  const gg = grid.getContext('2d')
  flags.forEach(([code], i) => gg.drawImage(images[code], (i % columns) * w, Math.floor(i / columns) * h, w, h))

  return [map.toDataURL('image/webp', 0.86), grid.toDataURL('image/webp', 0.9)]
}

const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH, args: ['--no-sandbox'] })
try {
  const page = await browser.newPage()
  const [map, grid] = await page.evaluate(draw, { shapes, small, flags })
  for (const [path, url] of [['public/textures/flags-4k.webp', map], ['public/flags/all.webp', grid]]) {
    const bytes = Buffer.from(url.split(',')[1], 'base64')
    writeFileSync(new URL(path, root), bytes)
    console.log(path, `${Math.round(bytes.length / 1024)} KB`)
  }
  const drawn = new Set([...shapes, ...small].map(s => s.code))
  const missing = countries.filter(c => !drawn.has(c.code)).map(c => c.name)
  if (missing.length) throw new Error(`No flag on the globe for: ${missing.join(', ')}`)
} finally {
  await browser.close()
}
