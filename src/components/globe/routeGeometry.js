// Pure maths for a route over the globe. Vectors are in globe radii, on the same
// axes as three-globe.

import { getCountry } from '../../utils/guides'

// Hand-placed route ends; every other country uses its centre from world.json
const COORDS = {
  BR: { lat: -14.2, lng: -51.9 },
  PT: { lat: 39.5, lng: -8 },
  ES: { lat: 40, lng: -3.7 },
  US: { lat: 38, lng: -97 },
}

export function countryCoords(code) {
  if (COORDS[code]) return COORDS[code]
  const { lat, lng } = getCountry(code)
  return { lat, lng }
}

const RAD = Math.PI / 180

export function toVec({ lat, lng }, radius = 1) {
  return [
    radius * Math.cos(lat * RAD) * Math.sin(lng * RAD),
    radius * Math.sin(lat * RAD),
    radius * Math.cos(lat * RAD) * Math.cos(lng * RAD),
  ]
}

function toLatLng([x, y, z]) {
  return {
    lat: Math.atan2(y, Math.hypot(x, z)) / RAD,
    lng: Math.atan2(x, z) / RAD,
  }
}

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const mix = (a, b, s, t) => a.map((v, i) => v * s + b[i] * t)

// The shortest way over the globe from one camera centre to another
export function blendCenters(from, to) {
  const a = toVec(from)
  const b = toVec(to)
  const angle = Math.acos(Math.min(1, Math.max(-1, dot(a, b))))
  const sin = Math.sin(angle)
  return {
    angle,
    at: t => (sin < 1e-5 ? to : toLatLng(mix(a, b, Math.sin((1 - t) * angle) / sin, Math.sin(t * angle) / sin))),
  }
}

const END_HEIGHT = 0.012 // both ends sit just above the country flags

// The camera keeps north up, so right above a pole the globe would spin around under
// it. It turns ahead of time instead, and passes the pole at a distance.
const HIGHEST_VIEW = 70 // degrees of latitude
const LOOK_AROUND = 0.28 // part of the route averaged on each side, less near the ends
const POLAR_TURN = 0.5 // part of the route on each side of the pole used to turn
const STEPS = 240

// Where the camera looks during a flight: on the route, but with its bends evened out
function smoothCenters(at, highest) {
  const path = Array.from({ length: STEPS + 1 }, (_, i) => at(i / STEPS))
  for (let i = 1; i <= STEPS; i++) {
    while (path[i].lng - path[i - 1].lng > 180) path[i].lng -= 360
    while (path[i].lng - path[i - 1].lng < -180) path[i].lng += 360
  }
  // The closer a route comes to a pole, the more its turn is spread over the flight around that point
  const heights = path.map(p => Math.abs(p.lat))
  const top = Math.max(...heights)
  const polar = Math.min(1, Math.max(0, (top - highest) / 15))
  const middle = heights.indexOf(top)
  const first = Math.max(0, middle - POLAR_TURN * STEPS)
  const last = Math.min(STEPS, middle + POLAR_TURN * STEPS)
  const turned = i => {
    const t = Math.min(1, Math.max(0, (i - first) / (last - first)))
    return path[0].lng + (path[STEPS].lng - path[0].lng) * t * t * (3 - 2 * t)
  }
  const centers = path.map((_, i) => {
    const reach = Math.min(i, STEPS - i, Math.round(LOOK_AROUND * STEPS))
    const near = path.slice(i - reach, i + reach + 1)
    const average = key => near.reduce((sum, p) => sum + p[key], 0) / near.length
    return { lat: Math.min(highest, Math.max(-highest, average('lat'))), lng: average('lng') * (1 - polar) + turned(i) * polar }
  })
  return t => {
    const i = Math.min(STEPS - 1, Math.floor(t * STEPS))
    const rest = t * STEPS - i
    const between = key => centers[i][key] + (centers[i + 1][key] - centers[i][key]) * rest
    return { lat: between('lat'), lng: between('lng') }
  }
}

// The path of a flight: the shortest way over the ground, higher in the middle
export function describeRoute(from, to) {
  const start = countryCoords(from)
  const end = countryCoords(to)
  const { angle, at } = blendCenters(start, end)
  const top = 0.015 + 0.045 * angle
  return {
    start,
    end,
    angle,
    pointAt: t => toVec(at(t), 1 + END_HEIGHT + top * Math.sin(Math.PI * t)),
    centerAt: smoothCenters(at, Math.max(HIGHEST_VIEW, Math.abs(start.lat), Math.abs(end.lat))),
  }
}
