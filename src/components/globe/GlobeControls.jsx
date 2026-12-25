import { useEffect, useRef, useState } from 'react'
import './GlobeControls.css'

// Camera altitudes matching the orbit controls' min and max distance
const MIN_ALT = 0.5
const MAX_ALT = 4.5
const ZOOM_STEP = 10
const RESUME_MS = 1000

// Slider position 0..100, higher is closer. Logarithmic so each step feels alike.
const toZoom = altitude =>
  Math.round(Math.min(100, Math.max(0, 100 * Math.log(MAX_ALT / altitude) / Math.log(MAX_ALT / MIN_ALT))))
const toAltitude = zoom => MAX_ALT * (MIN_ALT / MAX_ALT) ** (zoom / 100)
// The slider runs opposite to longitude, so dragging right moves the surface right
const toSpin = lng => Math.round(((((-lng + 180) % 360) + 360) % 360) - 180)

const PANEL = 'absolute z-10 flex items-center rounded-full border border-white/15 bg-[#050a14]/85'
const BUTTON = `w-11 h-11 shrink-0 rounded-full text-xl text-white/80 hover:bg-white/10
  disabled:opacity-40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#6B8CAE]`

// Zoom and rotate sliders. `heldRef` is true while one is in use, so that
// hovering cannot restart auto-rotate; `onRelease` restarts it if allowed.
export default function GlobeControls({ globeRef, heldRef, onUse, onRelease, disabled }) {
  const [view, setView] = useState({ zoom: 50, spin: 0 })
  const pressedRef = useRef(false)
  const timerRef = useRef()

  // Follow the camera however it moves: drag, touch, scroll, auto-rotate. Not during
  // a flight, when the sliders are off and only have to be right at the end.
  useEffect(() => {
    const globe = globeRef.current
    if (!globe || disabled) return
    const controls = globe.controls()
    const sync = () => {
      const { lng, altitude } = globe.pointOfView()
      const next = { zoom: toZoom(altitude), spin: toSpin(lng) }
      setView(prev => (prev.zoom === next.zoom && prev.spin === next.spin ? prev : next))
    }
    sync()
    controls.addEventListener('change', sync)
    return () => controls.removeEventListener('change', sync)
  }, [globeRef, disabled])

  function hold() {
    clearTimeout(timerRef.current)
    heldRef.current = true
    onUse()
  }

  function releaseSoon() {
    clearTimeout(timerRef.current)
    timerRef.current = setTimeout(() => {
      heldRef.current = false
      onRelease()
    }, RESUME_MS)
  }

  // A drag can end outside the slider, so listen on the window
  useEffect(() => {
    const up = () => {
      if (!pressedRef.current) return
      pressedRef.current = false
      releaseSoon()
    }
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', up)
    return () => {
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', up)
      clearTimeout(timerRef.current)
      heldRef.current = false
    }
  })

  function move(change) {
    hold()
    const globe = globeRef.current
    globe.pointOfView({ ...globe.pointOfView(), ...change })
    if (!pressedRef.current) releaseSoon()
  }

  function setZoom(zoom) {
    const next = Math.min(100, Math.max(0, zoom))
    setView(prev => ({ ...prev, zoom: next }))
    move({ altitude: toAltitude(next) })
  }

  function setSpin(spin) {
    setView(prev => ({ ...prev, spin }))
    move({ lng: -spin })
  }

  const press = () => {
    pressedRef.current = true
    hold()
  }

  return (
    <>
      <div role="group" aria-label="Zoom" className={`${PANEL} right-2 bottom-[68px] flex-col`}>
        <button type="button" aria-label="Zoom in" className={BUTTON} disabled={disabled}
          onClick={() => setZoom(view.zoom + ZOOM_STEP)}>+</button>
        <input
          type="range" min="0" max="100" value={view.zoom} disabled={disabled}
          aria-label="Zoom level" aria-orientation="vertical" aria-valuetext={`${view.zoom}%`}
          className="globe-slider globe-slider-vertical"
          onPointerDown={press}
          onChange={e => setZoom(Number(e.target.value))}
        />
        <button type="button" aria-label="Zoom out" className={BUTTON} disabled={disabled}
          onClick={() => setZoom(view.zoom - ZOOM_STEP)}>−</button>
      </div>

      <div className={`${PANEL} bottom-4 left-1/2 -translate-x-1/2 w-[min(288px,calc(100vw-32px))] px-4`}>
        <input
          type="range" min="-180" max="180" value={view.spin} disabled={disabled}
          aria-label="Rotate globe"
          aria-valuetext={`Longitude ${Math.abs(view.spin)}° ${view.spin > 0 ? 'west' : 'east'}`}
          className="globe-slider w-full"
          onPointerDown={press}
          onChange={e => setSpin(Number(e.target.value))}
        />
      </div>
    </>
  )
}
