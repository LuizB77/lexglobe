// Draws the globe with fewer pixels on computers that cannot keep up. It takes one
// small step at a time, and takes back a step that did not help.

const SLOW_MS = 23 // under about 43 frames a second
const SAMPLE = 45 // frames
const STEP = 0.25

export default function keepSmooth(globe, best) {
  let ratio = best
  let before = null // frame time before the last step
  let times = []
  let last = null
  let request

  const apply = next => {
    ratio = next
    globe.renderer().setPixelRatio(ratio)
    globe.renderer().render(globe.scene(), globe.camera()) // a resized canvas is blank until drawn
  }
  apply(best)
  if (best <= 1) return

  function step(now) {
    if (last !== null && now - last < 250) times.push(now - last) // longer gaps are hidden tabs
    last = now
    if (times.length >= SAMPLE) {
      const typical = times.sort((a, b) => a - b)[SAMPLE >> 1]
      times = []
      if (before && typical > before * 0.9) return apply(ratio + STEP)
      before = null
      if (typical > SLOW_MS) {
        if (ratio <= 1) return
        before = typical
        apply(Math.max(1, ratio - STEP))
      }
    }
    request = requestAnimationFrame(step)
  }
  // The first seconds are busy with loading and say nothing about the computer
  const timer = setTimeout(() => { request = requestAnimationFrame(step) }, 4000)
  return () => {
    clearTimeout(timer)
    cancelAnimationFrame(request)
  }
}
