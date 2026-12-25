import { useEffect, useRef, useState, useCallback } from 'react'
import Globe from 'react-globe.gl'
import * as THREE from 'three'
import useRouteFlight from './useRouteFlight'
import { countryCoords } from './routeGeometry'
import { borderPositions, countryAt, loadShapes } from './countryShapes'
import { createEarth, sunDirection } from './earth'
import FlagLayer from './FlagLayer'
import keepSmooth from './keepSmooth'
import { LEVELS, levelOf } from '../../utils/guides'
import GlobeControls from './GlobeControls'

const BORDER_RADIUS = 100.2

export default function GlobeView({ onCountryClick, onCountryHover, globeRef: externalRef, onMobileCountryTap, route, zooming, onRouteLandedChange, selectedCodes = '', focusCode = null, showControls = false }) {
  const internalRef = useRef()
  const globeRef = externalRef || internalRef
  const [earth, setEarth] = useState(null)
  const [shapes, setShapes] = useState(null)
  const pieces = shapes?.pieces
  const [hovered, setHovered] = useState(null)
  const [dimensions, setDimensions] = useState({
    width: window.innerWidth,
    height: window.innerHeight,
  })

  useEffect(() => {
    let cancelled = false
    let created = null
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    createEarth({ small: window.innerWidth < 768 || window.matchMedia('(pointer: coarse)').matches, still }).then(next => {
      if (cancelled) return next.dispose()
      created = next
      setEarth(next)
    }).catch(err => console.error('Earth textures failed to load:', err))
    return () => {
      cancelled = true
      created?.dispose()
    }
  }, [])

  // The sun moves slowly, so once a minute is enough
  useEffect(() => {
    if (!earth) return
    const interval = setInterval(() => earth.sun.value.copy(sunDirection()), 60000)
    return () => clearInterval(interval)
  }, [earth])

  useEffect(() => {
    let cancelled = false
    loadShapes()
      .then(loaded => { if (!cancelled) setShapes(loaded) })
      .catch(err => console.error('Country shapes failed to load:', err))
    return () => { cancelled = true }
  }, [])

  // Resize
  useEffect(() => {
    const handleResize = () => setDimensions({ width: window.innerWidth, height: window.innerHeight })
    window.addEventListener('resize', handleResize)
    return () => window.removeEventListener('resize', handleResize)
  }, [])

  // Route arc. While a route is active nothing else may move or spin the camera.
  const [globeReady, setGlobeReady] = useState(false)
  const [routeLanded, setRouteLanded] = useState(false)
  const handleGlobeReady = useCallback(() => setGlobeReady(true), [])
  const handleLandedChange = useCallback(landed => {
    setRouteLanded(landed)
    onRouteLandedChange?.(landed)
  }, [onRouteLandedChange])
  const routeActive = Boolean(route?.from && route?.to && route.from !== route.to)
  const isFlightAnimating = routeActive && !routeLanded
  const destination = route?.to
  const routeActiveRef = useRef(routeActive)
  useEffect(() => { earth?.setBusy(isFlightAnimating) }, [earth, isFlightAnimating])
  const introTimerRef = useRef()

  // An open country guide keeps the globe on that country
  const focusRef = useRef(focusCode)
  const heldStill = useCallback(() => routeActiveRef.current || Boolean(focusRef.current), [])

  // While a slider is in use nothing else may restart auto-rotate
  const sliderHeldRef = useRef(false)
  const hoveringRef = useRef(false)
  function handleSliderUse() {
    clearTimeout(introTimerRef.current)
    globeRef.current.controls().autoRotate = false
  }
  function handleSliderRelease() {
    if (!globeRef.current) return
    globeRef.current.controls().autoRotate = !heldStill() && !hoveringRef.current
  }

  useEffect(() => {
    if (!globeReady || !globeRef.current) return
    return keepSmooth(globeRef.current, Math.min(1.5, window.devicePixelRatio || 1))
  }, [globeReady, globeRef])

  useEffect(() => {
    const wasActive = routeActiveRef.current
    routeActiveRef.current = routeActive
    if (routeActive) {
      clearTimeout(introTimerRef.current)
      if (globeRef.current) {
        globeRef.current.controls().autoRotate = false
      }
    } else if (wasActive && globeRef.current) {
      // Route cleared: resume spinning at the normal distance. This also overrides
      // any route camera move that is still running.
      const globe = globeRef.current
      globe.controls().autoRotate = true
      globe.pointOfView({ altitude: 1.8 }, 1800)
    }
  }, [routeActive, globeRef])

  useRouteFlight(globeRef, route, globeReady, zooming, handleLandedChange)

  // Globe controls
  useEffect(() => {
    const globe = globeRef.current
    if (!globeReady || !globe) return
    globe.controls().autoRotate = !heldStill()
    globe.controls().autoRotateSpeed = 0.35
    globe.controls().enableZoom = true
    globe.controls().minDistance = 150
    globe.controls().maxDistance = 550
  }, [globeReady, globeRef, heldStill])

  // Initial camera
  useEffect(() => {
    const globe = globeRef.current
    if (!globeReady || !globe || heldStill()) return
    introTimerRef.current = setTimeout(() => {
      globe.pointOfView({ lat: -14.2, lng: -51.9, altitude: 1.8 }, 1500)
    }, 600)
    return () => clearTimeout(introTimerRef.current)
  }, [globeReady, globeRef, heldStill])

  useEffect(() => {
    focusRef.current = focusCode
    const globe = globeRef.current
    if (!globeReady || !globe || routeActiveRef.current) return
    globe.controls().autoRotate = !focusCode
    if (!focusCode) return
    clearTimeout(introTimerRef.current)
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    globe.pointOfView({ ...countryCoords(focusCode), altitude: 1.5 }, reducedMotion ? 0 : 1200)
  }, [focusCode, globeReady, globeRef])

  // Clouds and borders
  useEffect(() => {
    const scene = globeReady && globeRef.current?.scene()
    if (!scene || !earth) return
    scene.add(earth.clouds)
    return () => { scene.remove(earth.clouds) }
  }, [globeReady, globeRef, earth])

  useEffect(() => {
    const scene = globeReady && globeRef.current?.scene()
    if (!scene || !shapes) return
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(borderPositions(shapes.borders, BORDER_RADIUS), 3))
    const borders = new THREE.LineSegments(geometry, new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.3, depthWrite: false }))
    borders.renderOrder = -1
    borders.raycast = () => {}
    scene.add(borders)
    return () => {
      scene.remove(borders)
      geometry.dispose()
      borders.material.dispose()
    }
  }, [globeReady, globeRef, shapes])

  // Flags show only on the country under the mouse and on chosen countries.
  // The destination's flag opens when the plane lands.
  const [flags, setFlags] = useState(null)
  const mouseRef = useRef(null) // { x, y, lat, lng } while the mouse is on the globe
  useEffect(() => {
    const scene = globeReady && globeRef.current?.scene()
    if (!scene || !pieces || !earth) return
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const layer = new FlagLayer(scene, pieces, earth.sun, still)
    setFlags(layer)
    return () => layer.dispose()
  }, [globeReady, globeRef, pieces, earth])

  const hoveredCode = hovered?.code
  useEffect(() => {
    const codes = new Set(selectedCodes.split(',').filter(Boolean))
    if (hoveredCode) codes.add(hoveredCode)
    if (isFlightAnimating) codes.delete(destination)
    flags?.show([...codes], mouseRef.current)
  }, [flags, hoveredCode, selectedCodes, isFlightAnimating, destination])

  const find = useCallback(coords => {
    const globe = globeRef.current
    return globe && pieces && coords ? countryAt(pieces, coords, globe.pointOfView().altitude) : null
  }, [pieces, globeRef])

  // Looks up what is under the mouse, at most once per frame
  const tooltipRef = useRef(null)
  const lookupRef = useRef(0)
  const lookUp = useCallback(() => {
    if (lookupRef.current) return
    lookupRef.current = requestAnimationFrame(() => {
      lookupRef.current = 0
      const globe = globeRef.current
      if (!globe) return
      const mouse = mouseRef.current
      const coords = mouse && globe.toGlobeCoords(mouse.x, mouse.y)
      if (coords) Object.assign(mouse, coords)
      const country = isFlightAnimating ? null : find(coords)
      const tooltip = tooltipRef.current
      if (tooltip && mouse) {
        const room = tooltip.offsetWidth + 24
        tooltip.style.transform = `translate(${Math.min(mouse.x + 16, window.innerWidth - room)}px, ${mouse.y + 20}px)`
      }
      setHovered(country)
    })
  }, [globeRef, find, isFlightAnimating])

  function handlePointerMove(e) {
    // Fingers have no hover, and a drag turns the globe
    if (e.pointerType === 'touch' || e.buttons) return
    const { left, top } = e.currentTarget.getBoundingClientRect()
    mouseRef.current = { x: e.clientX - left, y: e.clientY - top }
    lookUp()
  }
  function handlePointerLeave() {
    mouseRef.current = null
    lookUp()
  }

  // A flight clears the hover, and landing brings it back
  useEffect(() => lookUp(), [lookUp])

  // The globe can also move under a mouse that is not moving
  useEffect(() => {
    const controls = globeReady && globeRef.current?.controls()
    if (!controls) return
    const onChange = () => { if (mouseRef.current) lookUp() }
    controls.addEventListener('change', onChange)
    return () => {
      controls.removeEventListener('change', onChange)
      cancelAnimationFrame(lookupRef.current)
      lookupRef.current = 0
    }
  }, [globeReady, globeRef, lookUp])

  useEffect(() => {
    hoveringRef.current = Boolean(hovered)
    const globe = globeReady && globeRef.current
    if (globe) globe.controls().autoRotate = !hovered && !heldStill() && !sliderHeldRef.current
    onCountryHover?.(hovered)
    // Only a change of country counts, not a new callback from the page
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hovered])

  const isMobile = window.innerWidth < 768

  const pickCountry = useCallback((country) => {
    if (!country) return
    setTimeout(() => {
      if (globeRef.current && !heldStill() && !sliderHeldRef.current) globeRef.current.controls().autoRotate = true
    }, 100)
    if (isMobile && onMobileCountryTap) {
      onMobileCountryTap(country)
    } else {
      onCountryClick(country, globeRef.current)
    }
  }, [onCountryClick, onMobileCountryTap, isMobile, heldStill])

  const handleGlobeClick = useCallback(coords => pickCountry(find(coords)), [pickCountry, find])

  if (!earth) {
    return (
      <div className="absolute inset-0 flex items-center justify-center"
        style={{ background: '#0a0a1a' }}>
        <div className="text-white/40 text-sm">Loading globe...</div>
      </div>
    )
  }

  return (
    <div
      className="absolute inset-0"
      style={{ background: '#05070d', cursor: hovered ? 'pointer' : 'default' }}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
    >
      <Globe
        ref={globeRef}
        onGlobeReady={handleGlobeReady}
        width={dimensions.width}
        height={dimensions.height}
        backgroundColor="rgba(0,0,0,0)"
        globeMaterial={earth.surface}
        showGraticules={false}
        showAtmosphere={true}
        atmosphereColor="#4da3ff"
        atmosphereAltitude={0.1}
        enablePointerInteraction={!isFlightAnimating}
        onGlobeClick={handleGlobeClick}
      />
      <div
        ref={tooltipRef}
        className={`absolute left-0 top-0 z-10 pointer-events-none px-3 py-2 rounded-xl border border-white/20
          bg-[#050d1a]/90 text-white transition-opacity duration-150 ${hovered ? 'opacity-100' : 'opacity-0'}`}
      >
        <strong className="block text-sm leading-tight">{hovered?.name}</strong>
        <span className="block mt-0.5 text-xs text-white/70">{hovered && LEVELS[levelOf(hovered.code)]}</span>
      </div>
      {showControls && globeReady && (
        <GlobeControls
          globeRef={globeRef}
          heldRef={sliderHeldRef}
          onUse={handleSliderUse}
          onRelease={handleSliderRelease}
          disabled={isFlightAnimating || zooming}
        />
      )}
    </div>
  )
}
