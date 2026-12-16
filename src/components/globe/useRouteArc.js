import { useEffect, useMemo, useState } from 'react'

const COORDS = {
  BR: { lat: -14.2, lng: -51.9 },
  PT: { lat: 39.5, lng: -8 },
  ES: { lat: 40, lng: -3.7 },
  US: { lat: 38, lng: -97 },
}

const FLY_MS = 1500
const DRAW_MS = 1800
const CAMERA_FOV = 50 // vertical degrees, globe.gl's default
const PICKER_BOTTOM = 240 // px from the top of the screen covered by nav + picker
const MIN_VIEW_ALT = 0.35
const MIN_ARC_ALT = 0.05 // keeps very short routes (PT–ES) lifted off the ground

const RAD = Math.PI / 180
const NO_ARCS = []

function toVec({ lat, lng }, radius = 1) {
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

function describeArc(from, to) {
  const start = COORDS[from]
  const end = COORDS[to]
  const a = toVec(start)
  const b = toVec(end)
  const angle = Math.acos(dot(a, b)) // radians
  const sum = [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
  return {
    start,
    end,
    angle,
    mid: toLatLng(sum),
    altitude: Math.max(MIN_ARC_ALT, angle * 0.25),
    // thinner lines on short arcs so they don't turn into a blob
    width: Math.min(1, Math.max(0.25, angle / 0.6)),
  }
}

// Camera position that fits the whole arc into the screen area below the picker
function viewOfArc({ start, end, angle, mid, altitude: height }) {
  const a = toVec(start)
  const b = toVec(end)
  const points = Array.from({ length: 9 }, (_, i) => {
    const t = i / 8
    const p = a.map((v, k) => v * (1 - t) + b[k] * t)
    const radius = (1 + height * Math.sin(Math.PI * t)) / Math.hypot(...p)
    return p.map(v => v * radius)
  })

  const tanY = Math.tan((CAMERA_FOV / 2) * RAD)
  const tanX = tanY * (window.innerWidth / window.innerHeight)
  // Screen edges in -1..1 units, y pointing up
  const top = 1 - (2 * PICKER_BOTTOM) / window.innerHeight
  const bottom = -0.9
  const side = 0.85
  // Preferred camera latitude: a bit south of the arc so its height reads as a curve
  const preferred = -Math.max(4, (angle / RAD) * 0.4)

  for (let distance = 1 + MIN_VIEW_ALT; distance < 4.5; distance += 0.05) {
    let best = null
    for (let tilt = -40; tilt <= 40; tilt++) {
      const center = { lat: mid.lat + tilt, lng: mid.lng }
      const forward = toVec(center)
      const east = [Math.cos(center.lng * RAD), 0, -Math.sin(center.lng * RAD)]
      const north = toVec({ lat: center.lat + 90, lng: center.lng })
      const fits = points.every(p => {
        const depth = distance - dot(p, forward)
        const x = dot(p, east) / depth / tanX
        const y = dot(p, north) / depth / tanY
        return Math.abs(x) <= side && y <= top && y >= bottom
      })
      if (fits && (!best || Math.abs(tilt - preferred) < Math.abs(best.tilt - preferred))) {
        best = { tilt, ...center }
      }
    }
    if (best) return { lat: best.lat, lng: best.lng, altitude: distance - 1 }
  }
  return { ...mid, altitude: 3.5 }
}

const startLat = d => d.start.lat
const startLng = d => d.start.lng
const endLat = d => d.end.lat
const endLng = d => d.end.lng
const altitude = d => d.altitude
const color = d => d.color
const stroke = d => d.stroke

// Flies the camera along the picked route and returns the arc props for <Globe>.
// `route` must be a new object every time the selection changes.
export default function useRouteArc(globeRef, route, ready, paused) {
  const [progress, setProgress] = useState({ route: null, drawn: false })

  const arcs = useMemo(() => {
    if (!route?.from || !route?.to) return []
    const arc = describeArc(route.from, route.to)
    // Core goes first: drawn after the glow it would be hidden inside it
    return [
      { ...arc, color: '#d6e6f5', stroke: 0.35 * arc.width },
      { ...arc, color: 'rgba(107,140,174,0.40)', stroke: 1.4 * arc.width },
    ]
  }, [route])

  useEffect(() => {
    const globe = globeRef.current
    if (paused || !ready || !globe || arcs.length === 0) return

    globe.controls().autoRotate = false
    // let short routes zoom in past the usual limit (radius 100 units)
    globe.controls().minDistance = 100 * (1 + MIN_VIEW_ALT)
    const view = viewOfArc(arcs[0])
    const timers = []

    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      globe.pointOfView(view)
      timers.push(setTimeout(() => setProgress({ route, drawn: true })))
    } else {
      globe.pointOfView({ ...arcs[0].start, altitude: 1.4 }, FLY_MS)
      timers.push(setTimeout(() => {
        setProgress({ route, drawn: false })
        globe.pointOfView(view, DRAW_MS)
      }, FLY_MS))
      timers.push(setTimeout(() => setProgress({ route, drawn: true }), FLY_MS + DRAW_MS))
    }

    return () => timers.forEach(clearTimeout)
  }, [globeRef, route, ready, arcs, paused])

  const started = progress.route === route
  const drawn = started && progress.drawn

  return {
    arcsData: started ? arcs : NO_ARCS,
    arcStartLat: startLat,
    arcStartLng: startLng,
    arcEndLat: endLat,
    arcEndLng: endLng,
    arcAltitude: altitude,
    arcColor: color,
    arcStroke: stroke,
    // One dash as long as the arc slides in once, then the line is made solid
    arcDashLength: 1,
    arcDashGap: drawn ? 0 : 2,
    arcDashInitialGap: drawn ? 0 : 1,
    arcDashAnimateTime: drawn ? 0 : DRAW_MS,
    arcsTransitionDuration: 0,
  }
}
