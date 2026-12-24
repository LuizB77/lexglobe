import { useEffect, useRef, useState, useCallback } from 'react'
import Globe from 'react-globe.gl'
import * as THREE from 'three'
import * as solar from 'solar-calculator'
import useRouteArc from './useRouteArc'
import { COUNTRY_ACCENTS, withAlpha } from './countryAccents'
import { countryCoords } from './routeGeometry'
import { LIBRARY_CODES, WORLD, getCountry, hasGuide } from '../../utils/guides'
import GlobeControls from './GlobeControls'

const ACTIVE_CODES = new Set(LIBRARY_CODES)

// Border shapes are matched to countries by their ISO number. Kosovo has none.
const CODE_BY_ID = new Map(WORLD.filter(c => c.id).map(c => [c.id, c.code]))
function getCountryCode(feat) {
  if (!feat) return null
  if (feat.properties?.name === 'Kosovo') return 'XK'
  return CODE_BY_ID.get(String(feat.id ?? '').padStart(3, '0')) || null
}

// Countries too small to have a border shape are picked by distance to their flag
const SMALL_COUNTRIES = WORLD.filter(c => c.small)
function smallCountryAt({ lat, lng }, reach) {
  let nearest = null
  let best = reach
  for (const c of SMALL_COUNTRIES) {
    const dLng = ((lng - c.lng + 540) % 360) - 180
    const distance = Math.hypot(lat - c.lat, dLng * Math.cos(lat * Math.PI / 180))
    if (distance < best) {
      best = distance
      nearest = c
    }
  }
  return nearest
}

// NASA Blue Marble (day) and Black Marble 2016 (night), served from public/
const earthTextureUrls = size => [`/textures/earth-day-${size}.jpg`, `/textures/earth-night-${size}.jpg`]
// Every country's flag in its own outline, built by scripts/build-flag-textures.mjs
const FLAGS_TEXTURE = '/textures/flags-4k.webp'
const EARTH_BUMP_TEXTURE = 'https://cdn.jsdelivr.net/npm/three-globe/example/img/earth-topology.png'

const FLAG_OPACITY = 0.6
const VELOCITY = 0 // 0 = use real current time only, no fast-forward

const dayNightShader = {
  vertexShader: `
    varying vec3 vNormal;
    varying vec2 vUv;
    void main() {
      vNormal = normalize(normalMatrix * normal);
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    #define PI 3.141592653589793
    uniform sampler2D dayTexture;
    uniform sampler2D nightTexture;
    uniform sampler2D flagTexture; // premultiplied alpha
    uniform float flagOpacity;
    uniform vec2 sunPosition;
    uniform vec2 globeRotation;
    varying vec3 vNormal;
    varying vec2 vUv;

    float toRad(in float a) {
      return a * PI / 180.0;
    }

    vec3 Polar2Cartesian(in vec2 c) {
      float theta = toRad(90.0 - c.x);
      float phi = toRad(90.0 - c.y);
      return vec3(
        sin(phi) * cos(theta),
        cos(phi),
        sin(phi) * sin(theta)
      );
    }

    void main() {
      float invLon = toRad(globeRotation.x);
      float invLat = -toRad(globeRotation.y);
      mat3 rotX = mat3(
        1, 0, 0,
        0, cos(invLat), -sin(invLat),
        0, sin(invLat), cos(invLat)
      );
      mat3 rotY = mat3(
        cos(invLon), 0, sin(invLon),
        0, 1, 0,
        -sin(invLon), 0, cos(invLon)
      );
      vec3 rotatedSunDirection = rotX * rotY * Polar2Cartesian(sunPosition);
      float intensity = dot(normalize(vNormal), normalize(rotatedSunDirection));
      vec4 dayColor = texture2D(dayTexture, vUv);
      vec4 nightColor = texture2D(nightTexture, vUv);
      // Black Marble paints unlit land violet-gray: make it neutral, leave the
      // darker ocean alone, and warm up the city lights
      float luma = dot(nightColor.rgb, vec3(0.2126, 0.7152, 0.0722));
      vec3 unlit = mix(nightColor.rgb, vec3(luma), smoothstep(0.07, 0.12, nightColor.b));
      vec3 cityLight = nightColor.rgb * vec3(1.0, 0.88, 0.66);
      nightColor.rgb = mix(unlit, cityLight, smoothstep(0.18, 0.45, nightColor.r));
      float blendFactor = smoothstep(-0.25, 0.25, intensity);
      vec4 earth = mix(nightColor, dayColor, blendFactor);
      vec4 flag = texture2D(flagTexture, vUv) * flagOpacity;
      flag.rgb *= mix(0.7, 1.0, blendFactor); // flags dim on the night side
      gl_FragColor = vec4(flag.rgb + earth.rgb * (1.0 - flag.a), 1.0);
    }
  `
}

const getPolygonGeometry = feat => feat.geometry
const getPolygonSideColor = () => null

const INVISIBLE_CAP_MATERIAL = new THREE.MeshBasicMaterial({ visible: false })
const HIGHLIGHT_CAP_MATERIAL = new THREE.MeshBasicMaterial({
  color: 0xffffff,
  transparent: true,
  opacity: 0.16,
  side: THREE.DoubleSide,
})

function buildInactiveBordersLine(features) {
  const r = 100 * 1.0041
  const rad = Math.PI / 180
  const toPoint = (lng, lat, out) => {
    const phi = (90 - lat) * rad
    const theta = (90 - lng) * rad
    const sinPhi = Math.sin(phi)
    out.push(
      r * sinPhi * Math.cos(theta),
      r * Math.cos(phi),
      r * sinPhi * Math.sin(theta),
    )
  }
  const positions = []
  for (const feat of features) {
    const code = getCountryCode(feat)
    if (code && ACTIVE_CODES.has(code)) continue
    const geom = feat?.geometry
    if (!geom) continue
    const rings = geom.type === 'Polygon'
      ? geom.coordinates
      : geom.type === 'MultiPolygon'
        ? geom.coordinates.flat(1)
        : []
    for (const ring of rings) {
      for (let i = 0; i < ring.length - 1; i++) {
        const [lng1, lat1] = ring[i]
        const [lng2, lat2] = ring[i + 1]
        if (Math.abs(lng2 - lng1) > 180) continue // the seam at the 180° line, not a border
        const span = Math.max(Math.abs(lng2 - lng1), Math.abs(lat2 - lat1))
        const steps = span > 5 ? Math.ceil(span / 5) : 1
        for (let s = 0; s < steps; s++) {
          const t0 = s / steps
          const t1 = (s + 1) / steps
          toPoint(lng1 + (lng2 - lng1) * t0, lat1 + (lat2 - lat1) * t0, positions)
          toPoint(lng1 + (lng2 - lng1) * t1, lat1 + (lat2 - lat1) * t1, positions)
        }
      }
    }
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  const material = new THREE.LineBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.22,
  })
  return new THREE.LineSegments(geometry, material)
}

function sunPosAt(dt) {
  const day = new Date(+dt).setUTCHours(0, 0, 0, 0)
  const t = solar.century(dt)
  const longitude = (day - dt) / 864e5 * 360 - 180
  return [longitude - solar.equationOfTime(t) / 4, solar.declination(t)]
}

export default function GlobeView({ onCountryClick, onCountryHover, globeRef: externalRef, onMobileCountryTap, route, zooming, onRouteLandedChange, selectedCodes = '', focusCode = null, showControls = false }) {
  const internalRef = useRef()
  const globeRef = externalRef || internalRef
  const [globeData, setGlobeData] = useState([])
  const [hoveredFeat, setHoveredFeat] = useState(null)
  const [globeMaterial, setGlobeMaterial] = useState(null)
  const [dt, setDt] = useState(+new Date())
  const [dimensions, setDimensions] = useState({
    width: window.innerWidth,
    height: window.innerHeight,
  })

  // Advance simulated time for sun movement (real-time-ish day/night drift)
  useEffect(() => {
    // Update to real current time every 60 seconds —
    // sun position changes very slowly in reality, no need
    // to recompute every frame
    const interval = setInterval(() => {
      setDt(+new Date())
    }, 60000)
    return () => clearInterval(interval)
  }, [])

  // Build the shader material from low-res textures, then swap in the sharp ones
  useEffect(() => {
    const loader = new THREE.TextureLoader()
    let cancelled = false
    let material = null
    const loadPair = size => Promise.all(earthTextureUrls(size).map(async url => {
      const texture = await loader.loadAsync(url)
      texture.anisotropy = 16 // three.js caps this at what the GPU supports
      return texture
    }))

    loadPair('low').then(([dayTexture, nightTexture]) => {
      if (cancelled) return
      material = new THREE.ShaderMaterial({
        uniforms: {
          dayTexture: { value: dayTexture },
          nightTexture: { value: nightTexture },
          flagTexture: { value: null },
          flagOpacity: { value: 0 },
          sunPosition: { value: new THREE.Vector2() },
          globeRotation: { value: new THREE.Vector2() },
        },
        vertexShader: dayNightShader.vertexShader,
        fragmentShader: dayNightShader.fragmentShader,
      })
      setGlobeMaterial(material)

      loader.loadAsync(FLAGS_TEXTURE).then(texture => {
        if (cancelled) return
        texture.premultiplyAlpha = true
        texture.anisotropy = 16
        material.uniforms.flagTexture.value = texture
        material.uniforms.flagOpacity.value = FLAG_OPACITY
      }).catch(err => console.error('Flags failed to load:', err))

      return loadPair(window.innerWidth < 768 ? '4k' : '8k').then(([day, night]) => {
        if (cancelled) return
        material.uniforms.dayTexture.value = day
        material.uniforms.nightTexture.value = night
        dayTexture.dispose()
        nightTexture.dispose()
      })
    }).catch(err => console.error('Earth textures failed to load:', err))

    return () => { cancelled = true }
  }, [])

  // Update sun position uniform every frame tick
  useEffect(() => {
    if (!globeMaterial) return
    const [lng, lat] = sunPosAt(dt)
    globeMaterial.uniforms.sunPosition.value.set(lng, lat)
  }, [dt, globeMaterial])

  // Load topojson
  useEffect(() => {
    const script = document.createElement('script')
    script.src = 'https://unpkg.com/topojson-client@3/dist/topojson-client.min.js'
    script.onload = () => {
      fetch('https://unpkg.com/world-atlas@2/countries-110m.json')
        .then(r => {
          if (!r.ok) throw new Error(`HTTP ${r.status}`)
          return r.json()
        })
        .then(world => {
          const features = window.topojson.feature(world, world.objects.countries).features
          setGlobeData(features)
        })
        .catch(err => console.error('Globe data failed to load:', err))
    }
    document.head.appendChild(script)
    return () => { if (document.head.contains(script)) document.head.removeChild(script) }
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
  const routeActiveRef = useRef(routeActive)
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
    globeRef.current.renderer()?.setPixelRatio(Math.min(1.5, window.devicePixelRatio || 1))
  }, [globeReady, globeRef])

  useEffect(() => {
    if (!isFlightAnimating) return
    hoveringRef.current = false
    setHoveredFeat(null)
    document.body.style.cursor = 'default'
  }, [isFlightAnimating])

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

  const arcProps = useRouteArc(globeRef, route, globeReady, zooming, handleLandedChange)

  // Globe controls
  useEffect(() => {
    const globe = globeRef.current
    if (!globeReady || !globe || globeData.length === 0) return
    globe.controls().autoRotate = !heldStill()
    globe.controls().autoRotateSpeed = 0.35
    globe.controls().enableZoom = true
    globe.controls().minDistance = 150
    globe.controls().maxDistance = 550
  }, [globeReady, globeData, globeRef, heldStill])

  // Initial camera
  useEffect(() => {
    const globe = globeRef.current
    if (!globeReady || !globe || globeData.length === 0 || heldStill()) return
    introTimerRef.current = setTimeout(() => {
      globe.pointOfView({ lat: -14.2, lng: -51.9, altitude: 1.8 }, 1500)
    }, 600)
    return () => clearTimeout(introTimerRef.current)
  }, [globeReady, globeData, globeRef, heldStill])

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

  // Update globeRotation uniform whenever camera moves
  const handleZoom = useCallback(({ lng, lat }) => {
    if (globeMaterial) {
      globeMaterial.uniforms.globeRotation.value.set(lng, lat)
    }
  }, [globeMaterial])

  useEffect(() => {
    const globe = globeRef.current
    if (!globe) return
    const controls = globe.controls()
    function onChange() {
      const pov = globe.pointOfView()
      handleZoom({ lng: pov.lng, lat: pov.lat })
    }
    controls.addEventListener('change', onChange)
    return () => controls.removeEventListener('change', onChange)
  }, [handleZoom, globeData])

  // Render all faint inactive borders in a single batched draw call instead of ~285 separate LineSegments
  useEffect(() => {
    const globe = globeRef.current
    if (!globeReady || !globe || globeData.length === 0) return
    const scene = globe.scene()
    if (!scene) return
    const borders = buildInactiveBordersLine(globeData)
    scene.add(borders)
    return () => {
      scene.remove(borders)
      borders.geometry.dispose()
      borders.material.dispose()
    }
  }, [globeReady, globeData, globeRef, heldStill])

  const isHighlighted = useCallback(feat => {
    const code = getCountryCode(feat)
    return feat === hoveredFeat || Boolean(code && selectedCodes.includes(code))
  }, [hoveredFeat, selectedCodes])

  const polygonCapMaterial = useCallback(
    feat => (isHighlighted(feat) ? HIGHLIGHT_CAP_MATERIAL : INVISIBLE_CAP_MATERIAL),
    [isHighlighted],
  )

  const polygonStroke = useCallback((feat) => {
    const code = getCountryCode(feat)
    const highlighted = isHighlighted(feat)
    if (ACTIVE_CODES.has(code)) return withAlpha(COUNTRY_ACCENTS[code], highlighted ? 1 : 0.75)
    // Other borders are rendered in one batched LineSegments object
    return highlighted ? 'rgba(255,255,255,0.85)' : null
  }, [isHighlighted])

  const polygonAltitude = useCallback(
    // ALL countries share the same base altitude now.
    // Only hover state changes altitude, and by a small amount.
    feat => (feat === hoveredFeat ? 0.01 : 0.004),
    [hoveredFeat],
  )

  const handleHover = useCallback((feat) => {
    const globe = globeRef.current
    hoveringRef.current = Boolean(feat)
    if (globe) globe.controls().autoRotate = !feat && !heldStill() && !sliderHeldRef.current
    setHoveredFeat(feat || null)
    document.body.style.cursor = feat ? 'pointer' : 'default'
    if (onCountryHover) {
      onCountryHover(getCountry(getCountryCode(feat)))
    }
  }, [onCountryHover, heldStill])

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

  const handleClick = useCallback((feat, event, coords) => {
    pickCountry((coords && smallCountryAt(coords, 0.6)) || getCountry(getCountryCode(feat)))
  }, [pickCountry])

  // In open sea the reach grows with distance, so island flags stay easy to hit
  const handleGlobeClick = useCallback((coords) => {
    const altitude = globeRef.current?.pointOfView().altitude ?? 1.8
    pickCountry(smallCountryAt(coords, 0.6 + altitude))
  }, [pickCountry])

  const polygonLabel = useCallback(feat => {
    const country = getCountry(getCountryCode(feat))
    if (!country) return ''
    const library = ACTIVE_CODES.has(country.code)
    const ready = library || hasGuide(country.code)
    const accent = COUNTRY_ACCENTS[country.code] || '#6B8CAE'
    const label = library ? 'Law library available' : ready ? 'Moving guide ready' : 'Guide not written yet'
    const dot = ready ? `<span style="color:${accent}">● </span>` : ''
    return `<div style="
      background:rgba(5,13,26,0.92);
      border:1px solid ${accent};
      border-radius:10px;padding:8px 14px;
      color:white;font-family:system-ui;font-size:13px;
      pointer-events:none;backdrop-filter:blur(8px)
    ">
      <strong>${country.name}</strong>
      <div style="color:${ready ? '#e5e7eb' : '#9ca3af'};font-size:11px;margin-top:3px">${dot}${label}</div>
    </div>`
  }, [])

  if (!globeMaterial) {
    return (
      <div className="absolute inset-0 flex items-center justify-center"
        style={{ background: '#0a0a1a' }}>
        <div className="text-white/40 text-sm">Loading globe...</div>
      </div>
    )
  }

  return (
    <div className="absolute inset-0" style={{ background: '#05070d' }}>
      <Globe
        ref={globeRef}
        {...arcProps}
        onGlobeReady={handleGlobeReady}
        width={dimensions.width}
        height={dimensions.height}
        backgroundColor="rgba(0,0,0,0)"
        globeMaterial={globeMaterial}
        bumpImageUrl={EARTH_BUMP_TEXTURE}
        showGraticules={false}
        showAtmosphere={true}
        atmosphereColor="#4da3ff"
        atmosphereAltitude={0.1}
        polygonsData={globeData}
        polygonGeoJsonGeometry={getPolygonGeometry}
        polygonCapMaterial={polygonCapMaterial}
        polygonSideColor={getPolygonSideColor}
        polygonStrokeColor={polygonStroke}
        polygonAltitude={polygonAltitude}
        polygonsTransitionDuration={300}
        polygonCapCurvatureResolution={5}
        enablePointerInteraction={!isFlightAnimating}
        onPolygonHover={handleHover}
        onPolygonClick={handleClick}
        onGlobeClick={handleGlobeClick}
        onZoom={handleZoom}
        polygonLabel={polygonLabel}
      />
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
