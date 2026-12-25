import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import FlightPath from './flightPath'
import { blendCenters, describeArc, frameArc } from './routeGeometry'

const RESET_MS = 1500
const LANDING_MS = 450
// After one slow frame the flight carries on from where it was instead of jumping.
// If every frame is slow, it keeps to the real time.
const MAX_FRAME_MS = 80
const TAKEOFF_AT = 0.72 // part of the first camera move after which the plane leaves

const clamp = x => Math.min(1, Math.max(0, x))
const easeInOut = x => (x < 0.5 ? 4 * x ** 3 : 1 - (2 - 2 * x) ** 3 / 2)
const mix = (a, b, t) => a + (b - a) * t

// Speeds up for the first quarter, cruises, and slows down for the last quarter
const RAMP = 0.25
function cruise(x) {
  const speed = 1 / (1 - RAMP)
  if (x < RAMP) return (speed * x * x) / (2 * RAMP)
  if (x > 1 - RAMP) return 1 - (speed * (1 - x) ** 2) / (2 * RAMP)
  return speed * (x - RAMP / 2)
}

// Screen area left free for the route: below the picker, clear of the edges
function freeArea() {
  const picker = document.querySelector('[aria-label="Plan a route"]')
  const top = picker ? picker.getBoundingClientRect().bottom : 160
  const side = Math.max(32, window.innerWidth * 0.1)
  return {
    left: side,
    right: window.innerWidth - side,
    top: top + 40,
    bottom: window.innerHeight - 64,
  }
}

const frame = arc => frameArc(arc, { width: window.innerWidth, height: window.innerHeight }, freeArea())

// Moves the globe on screen without turning the camera
function setShift(globe, [x, y]) {
  const { innerWidth: w, innerHeight: h } = window
  globe.camera().setViewOffset(w, h, -x, -y, w, h)
}
function getShift(globe) {
  const { view } = globe.camera()
  return view?.enabled ? [-view.offsetX, -view.offsetY] : [0, 0]
}

// Calls `onFrame` with the time played so far until it returns false. Returns a cancel function.
function play(onFrame) {
  let played = 0
  let last = null
  let before = 0
  let request = requestAnimationFrame(function step(now) {
    if (last !== null) {
      played += Math.min(Math.max(MAX_FRAME_MS, before * 1.5), now - last)
      before = now - last
    }
    last = now
    if (onFrame(played) !== false) request = requestAnimationFrame(step)
  })
  return () => cancelAnimationFrame(request)
}

// Flies the camera and a plane along the picked route.
// `route` must be a new object every time the selection changes.
export default function useRouteArc(globeRef, route, ready, paused, onLandedChange) {
  const [landedRoute, setLandedRoute] = useState(null)
  const framedRef = useRef(null)

  const arc = useMemo(
    () => (route?.from && route?.to && route.from !== route.to ? describeArc(route.from, route.to) : null),
    [route],
  )
  const landed = arc !== null && landedRoute === route

  useEffect(() => {
    onLandedChange?.(landed)
  }, [landed, onLandedChange])

  // The line, dots and plane live as long as the route
  const pathRef = useRef(null)
  useEffect(() => {
    const globe = globeRef.current
    if (!ready || !globe || !arc) return
    // Sized for how far away the camera will end up
    const path = new FlightPath(arc, Math.min(1.5, Math.max(0.4, frame(arc).view.altitude / 1.8)))
    // Prepare the graphics card now, so nothing has to load in the middle of the flight
    globe.scene().add(path.group)
    globe.renderer().compile(path.group, globe.camera(), globe.scene())
    path.group.visible = false
    pathRef.current = path
    return () => {
      pathRef.current = null
      path.dispose()
    }
  }, [globeRef, ready, arc])

  useEffect(() => {
    const globe = globeRef.current
    if (!ready || !globe) return
    const fromShift = getShift(globe)

    // No route, or the camera is busy entering a country: put the globe back in the middle
    if (!arc || paused) {
      if (!fromShift[0] && !fromShift[1]) return
      return play(ms => {
        const t = easeInOut(clamp(ms / RESET_MS))
        setShift(globe, fromShift.map(v => mix(v, 0, t)))
        return ms < RESET_MS
      })
    }

    globe.controls().autoRotate = false
    const path = pathRef.current
    const { view, offset } = frame(arc)
    const finish = () => {
      globe.pointOfView(view)
      path.place(1, globe.camera(), 1)
      setShift(globe, offset)
      setLandedRoute(route)
    }

    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      return play(() => {
        path.group.visible = true
        finish()
        return false
      })
    }

    const from = globe.pointOfView()
    // Close to the ground for take-off
    const near = { ...arc.start, altitude: Math.min(1.4, view.altitude) }
    const toStart = blendCenters(from, near)
    const approachMs = 650 + 500 * toStart.angle
    const flightMs = 1900 + 950 * arc.angle
    const takeoff = approachMs * TAKEOFF_AT

    // One clock moves the camera, the plane and its line together
    return play(ms => {
      const approach = easeInOut(clamp(ms / approachMs))
      const time = clamp((ms - takeoff) / flightMs)
      const follow = easeInOut(time) * 0.35 + cruise(time) * 0.65
      const center = blendCenters(toStart.at(approach), view).at(follow)
      globe.pointOfView({ ...center, altitude: mix(mix(from.altitude, near.altitude, approach), view.altitude, follow) })
      setShift(globe, fromShift.map((v, i) => mix(mix(v, 0, approach), offset[i], follow)))

      path.group.visible = ms >= takeoff * 0.8
      const landing = clamp((ms - takeoff - flightMs) / LANDING_MS)
      path.place(cruise(time), globe.camera(), landing)
      if (landing < 1) return true
      finish()
      return false
    })
  }, [globeRef, route, ready, arc, paused])

  // Reframe a finished route when the window changes size or the phone is turned
  useEffect(() => {
    framedRef.current = landed && !paused ? arc : null
  }, [landed, paused, arc])

  const reframe = useCallback(() => {
    // wait two frames so the globe has taken its new size first
    requestAnimationFrame(() => requestAnimationFrame(() => {
      const globe = globeRef.current
      if (!globe || !framedRef.current) return
      const { view, offset } = frame(framedRef.current)
      globe.pointOfView(view)
      setShift(globe, offset)
    }))
  }, [globeRef])

  useEffect(() => {
    window.addEventListener('resize', reframe)
    return () => window.removeEventListener('resize', reframe)
  }, [reframe])
}
