import { feature, mesh } from 'topojson-client'
import atlasUrl from 'world-atlas/countries-50m.json?url'
import { WORLD, getCountry } from '../../utils/guides'

// Outlines of every country, used to draw borders, find the country under the
// mouse and cut each flag to its country's shape.

const RAD = Math.PI / 180

// Shapes are matched to countries by their ISO number. Kosovo has none.
const CODE_BY_ID = new Map(WORLD.filter(c => c.id).map(c => [c.id, c.code]))
const codeOf = f =>
  CODE_BY_ID.get(String(f.id ?? '').padStart(3, '0')) ?? (f.properties?.name === 'Kosovo' ? 'XK' : null)

const boxOf = ring => {
  const box = [Infinity, Infinity, -Infinity, -Infinity]
  for (const [lng, lat] of ring) {
    box[0] = Math.min(box[0], lng)
    box[1] = Math.min(box[1], lat)
    box[2] = Math.max(box[2], lng)
    box[3] = Math.max(box[3], lat)
  }
  return box
}

// Lets an outline that crosses the 180° line run past it instead of jumping back
function unroll(ring) {
  let shift = 0
  return ring.map(([lng, lat], i) => {
    if (i && lng - ring[i - 1][0] > 180) shift -= 360
    if (i && lng - ring[i - 1][0] < -180) shift += 360
    return [lng + shift, lat]
  })
}

// Drops the points of a line that nobody can see are missing. `slack` is in degrees.
function simplify(line, slack) {
  const keep = new Set([0, line.length - 1])
  const stack = [[0, line.length - 1]]
  while (stack.length) {
    const [first, last] = stack.pop()
    const [x1, y1] = line[first]
    const [dx, dy] = [line[last][0] - x1, line[last][1] - y1]
    const length = dx * dx + dy * dy
    let [far, index] = [slack * slack, 0]
    for (let i = first + 1; i < last; i++) {
      const [px, py] = [line[i][0] - x1, line[i][1] - y1]
      const t = length ? Math.min(1, Math.max(0, (px * dx + py * dy) / length)) : 0
      const distance = (px - t * dx) ** 2 + (py - t * dy) ** 2
      if (distance > far) [far, index] = [distance, i]
    }
    if (index) {
      keep.add(index)
      stack.push([first, index], [index, last])
    }
  }
  return line.filter((_, i) => keep.has(i))
}

// `pieces` has one entry per piece of land: { code, rings, box }.
// `borders` has every border and coast once, as lines to draw.
export async function loadShapes() {
  const response = await fetch(atlasUrl)
  if (!response.ok) throw new Error(`HTTP ${response.status}`)
  const atlas = await response.json()
  const pieces = feature(atlas, atlas.objects.countries).features.flatMap(f => {
    const polygons = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates
    return polygons.map(outlines => {
      const rings = outlines.map(unroll)
      return { code: codeOf(f), rings, box: boxOf(rings[0]) }
    })
  })
  const borders = mesh(atlas, atlas.objects.countries).coordinates.map(line => simplify(unroll(line), 0.03))
  return { pieces, borders }
}

// Same axes as three-globe: latitude 0, longitude 0 faces +z
export function toPoint(lat, lng, radius, out = []) {
  const flat = radius * Math.cos(lat * RAD)
  out.push(flat * Math.sin(lng * RAD), radius * Math.sin(lat * RAD), flat * Math.cos(lng * RAD))
  return out
}

export function borderPositions(borders, radius) {
  const positions = []
  for (const line of borders) {
    for (let i = 1; i < line.length; i++) {
      const [lng1, lat1] = line[i - 1]
      const [lng2, lat2] = line[i]
      // Skip the seam at the 180° line, which is not a border
      if (Math.abs(lng1) > 179.99 && Math.abs(lng2) > 179.99) continue
      const steps = Math.ceil(Math.max(Math.abs(lng2 - lng1), Math.abs(lat2 - lat1)) / 3) || 1
      for (let s = 0; s < steps; s++) {
        const at = t => toPoint(lat1 + (lat2 - lat1) * t, lng1 + (lng2 - lng1) * t, radius, positions)
        at(s / steps)
        at((s + 1) / steps)
      }
    }
  }
  return positions
}

function isInside(rings, lng, lat) {
  let inside = false
  for (const ring of rings) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [x1, y1] = ring[i]
      const [x2, y2] = ring[j]
      if (y1 > lat !== y2 > lat && lng < ((x2 - x1) * (lat - y1)) / (y2 - y1) + x1) inside = !inside
    }
  }
  return inside
}

// Countries too small to see are found by distance to their position instead
const SMALL_COUNTRIES = WORLD.filter(c => c.small)
function smallCountryAt({ lat, lng }, reach) {
  let nearest = null
  let best = reach
  for (const c of SMALL_COUNTRIES) {
    const dLng = ((lng - c.lng + 540) % 360) - 180
    const distance = Math.hypot(lat - c.lat, dLng * Math.cos(lat * RAD))
    if (distance < best) {
      best = distance
      nearest = c
    }
  }
  return nearest
}

// In open sea the reach grows with distance, so islands stay easy to hit
export function countryAt(pieces, { lat, lng }, altitude) {
  const land = pieces.find(({ rings, box }) => lat >= box[1] && lat <= box[3] &&
    [lng, lng + 360, lng - 360].some(x => x >= box[0] && x <= box[2] && isInside(rings, x, lat)))
  const small = smallCountryAt({ lat, lng }, land ? 0.6 : 0.6 + altitude)
  return small ?? (land?.code ? getCountry(land.code) : null)
}

const areaOf = b => (b[2] - b[0]) * (b[3] - b[1])

// Pieces of a country that lie close together share one flag, so far-away parts
// such as Alaska or French Guiana get a flag of their own
export function flagGroups(pieces, code) {
  const { small, lat, lng } = getCountry(code)
  if (small) return [{ box: [lng - 0.8, lat - 0.6, lng + 0.8, lat + 0.6], pieces: [] }]
  const groups = []
  const sorted = pieces.filter(p => p.code === code).sort((a, b) => areaOf(b.box) - areaOf(a.box))
  for (const piece of sorted) {
    const fit = [0, 360, -360].flatMap(shift => groups.map(group => ({ group, shift }))).find(({ group: { box: b }, shift }) => {
      const cx = (piece.box[0] + piece.box[2]) / 2 + shift
      const cy = (piece.box[1] + piece.box[3]) / 2
      const mx = (b[2] - b[0]) * 0.25 + 2
      const my = (b[3] - b[1]) * 0.25 + 2
      return cx > b[0] - mx && cx < b[2] + mx && cy > b[1] - my && cy < b[3] + my
    })
    const shift = fit?.shift ?? 0
    const moved = shift
      ? { rings: piece.rings.map(r => r.map(([x, y]) => [x + shift, y])), box: [piece.box[0] + shift, piece.box[1], piece.box[2] + shift, piece.box[3]] }
      : piece
    if (!fit) {
      groups.push({ box: moved.box, pieces: [moved] })
      continue
    }
    const { group } = fit
    group.pieces.push(moved)
    group.box = [
      Math.min(group.box[0], moved.box[0]), Math.min(group.box[1], moved.box[1]),
      Math.max(group.box[2], moved.box[2]), Math.max(group.box[3], moved.box[3]),
    ]
  }
  return groups
}
