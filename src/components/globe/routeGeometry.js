// Pure maths for the route arc: its shape, and the camera that frames it.
// Vectors are in globe radii, on the same axes as three-globe.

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

export const ARC_END_ALT = 0.012 // both ends sit just above the country polygons
const ARC_ALT_PER_RADIAN = 0.09 // higher than this and the line leaves the ground backwards
const MIN_ARC_ALT = 0.022
const ARC_CLEARANCE = 1.02 // globe radii the middle of the line must stay above
const CAMERA_FOV = 50 // vertical degrees, globe.gl's default
const CAMERA_TILT = 11 // degrees the camera sits to the south side of the route
const MIN_VIEW_ALT = 0.5 // any closer and the map turns blurry
const MAX_VIEW_ALT = 4.5 // the controls' own zoom-out limit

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
const unit = a => a.map(v => v / Math.hypot(...a))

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

// A curve between far-apart countries would cut through the globe, so it has to
// start higher. Solves the curve's midpoint for the altitude that clears the ground.
function clearingAltitude(angle) {
  const ends = 0.25 * (1 + ARC_END_ALT) * Math.cos(angle / 2)
  const control = (ARC_CLEARANCE - ends) / (0.75 * Math.cos(angle / 4))
  return (control - 1 + ARC_END_ALT * 0.5) / 1.5
}

export function describeArc(from, to) {
  const start = countryCoords(from)
  const end = countryCoords(to)
  const { angle } = blendCenters(start, end) // radians
  return {
    start,
    end,
    angle,
    altitude: Math.max(MIN_ARC_ALT, angle * ARC_ALT_PER_RADIAN, clearingAltitude(angle)),
  }
}

// The four cubic Bézier control points used by three-globe, in unit globe radii
export function arcControlPoints({ start, end, angle, altitude }) {
  const a = toVec(start)
  const b = toVec(end)
  const sinAngle = Math.sin(angle)
  const onGreatCircle = (t, radius) => {
    if (sinAngle < 1e-6) return a.map(v => v * radius)
    return mix(
      a,
      b,
      (radius * Math.sin((1 - t) * angle)) / sinAngle,
      (radius * Math.sin(t * angle)) / sinAngle,
    )
  }
  const control = 1 + altitude + (altitude - ARC_END_ALT) * 0.5
  return [
    onGreatCircle(0, 1 + ARC_END_ALT),
    onGreatCircle(0.25, control),
    onGreatCircle(0.75, control),
    onGreatCircle(1, 1 + ARC_END_ALT),
  ]
}

// The same cubic Bézier that three-globe draws, sampled from start to end
export function arcPoints(arc, samples = 40) {
  const p = arcControlPoints(arc)
  return Array.from({ length: samples + 1 }, (_, i) => {
    const t = i / samples
    const u = 1 - t
    return [0, 1, 2].map(k => u ** 3 * p[0][k] + 3 * u * u * t * p[1][k] + 3 * u * t * t * p[2][k] + t ** 3 * p[3][k])
  })
}

// Where a point lands for a camera above `center`, in pixels from the globe's centre (y down)
export function project(point, center, altitude, screenHeight) {
  const east = [Math.cos(center.lng * RAD), 0, -Math.sin(center.lng * RAD)]
  const north = toVec({ lat: center.lat + 90, lng: center.lng })
  const depth = 1 + altitude - dot(point, toVec(center))
  const scale = screenHeight / 2 / Math.tan((CAMERA_FOV / 2) * RAD) / depth
  return [dot(point, east) * scale, -dot(point, north) * scale]
}

// Camera position and screen shift that fit the arc into the `area` rectangle (px)
export function frameArc(arc, screen, area) {
  const a = toVec(arc.start)
  const b = toVec(arc.end)
  const mid = unit(mix(a, b, 1, 1))
  // Sit on the southern side of the route so the arc bows upward, evenly from both ends
  let side = unit([a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]])
  if (side[1] > 0) side = side.map(v => -v)
  const center = toLatLng(mix(mid, side, Math.cos(CAMERA_TILT * RAD), Math.sin(CAMERA_TILT * RAD)))
  const points = arcPoints(arc)

  let altitude = MIN_VIEW_ALT
  let box
  for (;;) {
    const xy = points.map(p => project(p, center, altitude, screen.height))
    const xs = xy.map(p => p[0])
    const ys = xy.map(p => p[1])
    box = { left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys) }
    const fits = box.right - box.left <= area.right - area.left && box.bottom - box.top <= area.bottom - area.top
    // the ends must also be on the near side of the globe
    const visible = [points[0], points[points.length - 1]].every(p => dot(p, toVec(center)) > 1.1 / (1 + altitude))
    if ((fits && visible) || altitude >= MAX_VIEW_ALT) break
    altitude += 0.05
  }

  return {
    view: { ...center, altitude },
    offset: [
      (area.left + area.right) / 2 - screen.width / 2 - (box.left + box.right) / 2,
      (area.top + area.bottom) / 2 - screen.height / 2 - (box.top + box.bottom) / 2,
    ],
  }
}
