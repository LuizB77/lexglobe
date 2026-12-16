import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import { ARC_END_ALT, arcControlPoints, describeArc, frameArc, toVec } from './routeGeometry'
import { createAirplaneMesh, placeAirplaneOnCurve } from './routeAirplane'

const FLY_MS = 1500
const DRAW_MS = 1800
const GLOBE_RADIUS = 100 // globe.gl's world units

// Core first: each wider layer is then drawn over the one inside it
const GLOW_LAYERS = [
  { width: 0.24, color: 'rgba(240,247,253,1)' },
  { width: 0.85, color: 'rgba(150,185,215,0.34)' },
  { width: 1.8, color: 'rgba(107,140,174,0.18)' },
  { width: 3.1, color: 'rgba(107,140,174,0.08)' },
]
const NONE = []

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

// Moves the globe on screen without turning the camera. Returns a cancel function.
function shiftGlobe(globe, [x, y], duration) {
  const camera = globe.camera()
  const from = camera.view?.enabled ? [-camera.view.offsetX, -camera.view.offsetY] : [0, 0]
  const began = performance.now()
  let request
  const step = () => {
    const t = duration ? Math.min(1, (performance.now() - began) / duration) : 1
    const eased = t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2
    const { innerWidth: w, innerHeight: h } = window
    camera.setViewOffset(
      w, h,
      -(from[0] + (x - from[0]) * eased),
      -(from[1] + (y - from[1]) * eased),
      w, h,
    )
    if (t < 1) request = requestAnimationFrame(step)
  }
  step()
  return () => cancelAnimationFrame(request)
}

let glowTexture
function makeDot(d) {
  if (!glowTexture) {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 64
    const context = canvas.getContext('2d')
    const gradient = context.createRadialGradient(32, 32, 0, 32, 32, 32)
    gradient.addColorStop(0, 'rgba(245,250,255,1)')
    gradient.addColorStop(0.22, 'rgba(210,228,245,0.95)')
    gradient.addColorStop(0.45, 'rgba(107,140,174,0.45)')
    gradient.addColorStop(1, 'rgba(107,140,174,0)')
    context.fillStyle = gradient
    context.fillRect(0, 0, 64, 64)
    glowTexture = new THREE.CanvasTexture(canvas)
  }
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture, depthWrite: false }))
  sprite.scale.setScalar(d.size)
  sprite.position.set(...toVec(d, GLOBE_RADIUS * (1 + ARC_END_ALT)))
  return sprite
}

const startLat = d => d.start.lat
const startLng = d => d.start.lng
const endLat = d => d.end.lat
const endLng = d => d.end.lng
const altitude = d => d.altitude
const color = d => d.color
const stroke = d => d.stroke
const keepPosition = () => {}

// Flies the camera along the picked route and returns the arc props for <Globe>.
// `route` must be a new object every time the selection changes.
export default function useRouteArc(globeRef, route, ready, paused, onLandedChange) {
  const [progress, setProgress] = useState({ route: null, drawn: false })
  const drawnRef = useRef(null)

  const scene = useMemo(() => {
    if (!route?.from || !route?.to || route.from === route.to) return null
    const arc = describeArc(route.from, route.to)
    // Lines, dots, and plane are sized for how far away the camera will end up
    const zoom = Math.min(1.1, Math.max(0.4, frame(arc).view.altitude / 1.8))
    const arcs = GLOW_LAYERS.map(l => ({ ...arc, color: l.color, stroke: l.width * zoom }))
    const dots = [arc.start, arc.end].map(p => ({ ...p, size: 4 * zoom }))
    const controlVectors = arcControlPoints(arc).map(
      ([x, y, z]) => new THREE.Vector3(x * GLOBE_RADIUS, y * GLOBE_RADIUS, z * GLOBE_RADIUS),
    )
    const curve = new THREE.CubicBezierCurve3(...controlVectors)
    return { arc, arcs, startDot: [dots[0]], dots, curve, planeScale: 2.6 * zoom }
  }, [route])

  useEffect(() => {
    const globe = globeRef.current
    if (!ready || !globe) return
    // No route, or the camera is busy entering a country: put the globe back in the middle
    if (!scene || paused) return shiftGlobe(globe, [0, 0], FLY_MS)

    globe.controls().autoRotate = false
    const { view, offset } = frame(scene.arc)
    const timers = []
    let cancelShift

    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      globe.pointOfView(view)
      cancelShift = shiftGlobe(globe, offset, 0)
      timers.push(setTimeout(() => setProgress({ route, drawn: true })))
    } else {
      globe.pointOfView({ ...scene.arc.start, altitude: 1.4 }, FLY_MS)
      cancelShift = shiftGlobe(globe, [0, 0], FLY_MS)
      timers.push(setTimeout(() => {
        setProgress({ route, drawn: false })
        globe.pointOfView(view, DRAW_MS)
        cancelShift = shiftGlobe(globe, offset, DRAW_MS)
      }, FLY_MS))
    }

    return () => {
      timers.forEach(clearTimeout)
      cancelShift()
    }
  }, [globeRef, route, ready, scene, paused])

  const started = scene !== null && progress.route === route
  const drawn = started && progress.drawn

  useEffect(() => {
    onLandedChange?.(drawn)
  }, [drawn, onLandedChange])

  // Fly the small white airplane and draw the arc from the same timing,
  // or place both at destination on reduced motion.
  useEffect(() => {
    const globe = globeRef.current
    if (!ready || !globe || !started || !scene) return
    const threeScene = globe.scene()
    if (!threeScene) return

    const arcUniforms = []
    threeScene.traverse(obj => {
      if (obj.__globeObjType === 'arc') {
        const dashTranslate = obj.children?.[0]?.material?.uniforms?.dashTranslate
        if (dashTranslate) arcUniforms.push(dashTranslate)
      }
    })

    const airplane = createAirplaneMesh()
    airplane.group.scale.setScalar(scene.planeScale)
    airplane.group.renderOrder = 2
    threeScene.add(airplane.group)

    const scratch = {
      pos: new THREE.Vector3(),
      tangent: new THREE.Vector3(),
      up: new THREE.Vector3(),
      right: new THREE.Vector3(),
      orthoUp: new THREE.Vector3(),
      rotMatrix: new THREE.Matrix4(),
    }

    const syncAt = t => {
      for (let i = 0; i < arcUniforms.length; i++) arcUniforms[i].value = t
      placeAirplaneOnCurve(airplane.group, scene.curve, t, scratch)
    }

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (reducedMotion) {
      syncAt(1)
      return () => {
        threeScene.remove(airplane.group)
        airplane.dispose()
      }
    }

    syncAt(0)
    const began = performance.now()
    let rafId = null
    const step = now => {
      const t = Math.min(1, (now - began) / DRAW_MS)
      syncAt(t)
      if (t < 1) {
        rafId = requestAnimationFrame(step)
      } else {
        setProgress({ route, drawn: true })
      }
    }
    rafId = requestAnimationFrame(step)

    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId)
      threeScene.remove(airplane.group)
      airplane.dispose()
    }
  }, [globeRef, ready, started, scene, route])

  // Reframe a finished arc when the window changes size or the phone is turned
  useEffect(() => {
    drawnRef.current = drawn && !paused ? scene : null
  }, [drawn, paused, scene])

  const reframe = useCallback(() => {
    // wait two frames so the globe has taken its new size first
    requestAnimationFrame(() => requestAnimationFrame(() => {
      const globe = globeRef.current
      if (!globe || !drawnRef.current) return
      const { view, offset } = frame(drawnRef.current.arc)
      globe.pointOfView(view)
      shiftGlobe(globe, offset, 0)
    }))
  }, [globeRef])

  useEffect(() => {
    window.addEventListener('resize', reframe)
    return () => window.removeEventListener('resize', reframe)
  }, [reframe])

  return {
    arcsData: started ? scene.arcs : NONE,
    arcStartLat: startLat,
    arcStartLng: startLng,
    arcEndLat: endLat,
    arcEndLng: endLng,
    arcStartAltitude: ARC_END_ALT,
    arcEndAltitude: ARC_END_ALT,
    arcAltitude: altitude,
    arcColor: color,
    arcStroke: stroke,
    arcCircularResolution: 12,
    // One dash as long as the arc is driven from the same RAF tick as the airplane, then made solid
    arcDashLength: 1,
    arcDashGap: drawn ? 0 : 2,
    arcDashInitialGap: drawn ? 0 : 1,
    arcDashAnimateTime: 0,
    arcsTransitionDuration: 0,
    // Glowing dot at each end; the far one appears once the line reaches it
    customLayerData: drawn ? scene.dots : started ? scene.startDot : NONE,
    customThreeObject: makeDot,
    customThreeObjectUpdate: keepPosition,
  }
}
