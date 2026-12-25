import { useEffect, useMemo, useRef, useState } from 'react'
import FlightPath from './flightPath'
import { blendCenters, describeRoute } from './routeGeometry'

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

// How far the camera stays from the ground at take-off and landing. Neighbours are
// seen from closer, so both countries still fill the screen.
const landingAltitude = angle => Math.min(1.5, 0.75 + angle)

// Flies a plane along the picked route. The camera stays over it the whole way and
// stops above the destination.
// `route` must be a new object every time the selection changes.
export default function useRouteFlight(globeRef, route, ready, paused, onLandedChange) {
  const [landedRoute, setLandedRoute] = useState(null)

  const trip = useMemo(
    () => (route?.from && route?.to && route.from !== route.to ? describeRoute(route.from, route.to) : null),
    [route],
  )
  const landed = trip !== null && landedRoute === route

  useEffect(() => {
    onLandedChange?.(landed)
  }, [landed, onLandedChange])

  // The line, dots and plane live as long as the route
  const pathRef = useRef(null)
  useEffect(() => {
    const globe = globeRef.current
    if (!ready || !globe || !trip) return
    const path = new FlightPath(trip, landingAltitude(trip.angle) / 1.6)
    // Prepare the graphics card now, so nothing has to load in the middle of the flight
    globe.scene().add(path.group)
    globe.renderer().compile(path.group, globe.camera(), globe.scene())
    path.group.visible = false
    pathRef.current = path
    return () => {
      pathRef.current = null
      path.dispose()
    }
  }, [globeRef, ready, trip])

  useEffect(() => {
    const globe = globeRef.current
    // While paused the camera is busy entering a country
    if (!ready || !globe || !trip || paused) return

    globe.controls().autoRotate = false
    const path = pathRef.current
    const altitude = landingAltitude(trip.angle)
    const finish = () => {
      globe.pointOfView({ ...trip.end, altitude })
      path.place(1, globe.camera(), 1)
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
    const approachMs = 650 + 500 * blendCenters(from, trip.start).angle
    const flightMs = 2000 + 1150 * trip.angle
    const takeoff = approachMs * TAKEOFF_AT
    const climb = 0.35 * trip.angle // long flights are seen from higher up

    // One clock moves the camera, the plane and its line together
    return play(ms => {
      const approach = easeInOut(clamp(ms / approachMs))
      const time = clamp((ms - takeoff) / flightMs)
      const flown = cruise(time)
      const landing = clamp((ms - takeoff - flightMs) / LANDING_MS)
      path.group.visible = ms >= takeoff * 0.8

      const center = blendCenters(from, trip.centerAt(flown)).at(approach)
      globe.pointOfView({ ...center, altitude: mix(from.altitude, altitude + climb * Math.sin(Math.PI * flown) ** 2, approach) })
      path.place(flown, globe.camera(), landing)
      if (landing < 1) return true
      finish()
      return false
    })
  }, [globeRef, route, ready, trip, paused])
}
