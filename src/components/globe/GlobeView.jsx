import { useEffect, useRef, useState, useCallback } from 'react'
import Globe from 'react-globe.gl'
import * as THREE from 'three'
import * as solar from 'solar-calculator'
import countries from '../../data/countries.json'
import useRouteArc from './useRouteArc'
import { COUNTRY_ACCENTS, withAlpha } from './countryAccents'
import { getFlagMaterial } from './flagMaterials'
import GlobeControls from './GlobeControls'

const ACTIVE_CODES = new Set(
  countries.filter(c => c.active).map(c => c.code)
)

// NASA Blue Marble (day) and Black Marble 2016 (night), served from public/
const earthTextureUrls = size => [`/textures/earth-day-${size}.jpg`, `/textures/earth-night-${size}.jpg`]
const EARTH_BUMP_TEXTURE = 'https://cdn.jsdelivr.net/npm/three-globe/example/img/earth-topology.png'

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
      gl_FragColor = mix(nightColor, dayColor, blendFactor);
    }
  `
}

const getPolygonGeometry = feat => feat.geometry
const getPolygonSideColor = () => null

const INVISIBLE_CAP_MATERIAL = new THREE.MeshBasicMaterial({ visible: false })
const HOVER_INACTIVE_CAP_MATERIAL = new THREE.MeshBasicMaterial({
  color: 0xffffff,
  transparent: true,
  opacity: 0.12,
  side: THREE.DoubleSide,
})

function buildInactiveBordersLine(features, getCountryCode) {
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
    opacity: 0.06,
  })
  return new THREE.LineSegments(geometry, material)
}

function sunPosAt(dt) {
  const day = new Date(+dt).setUTCHours(0, 0, 0, 0)
  const t = solar.century(dt)
  const longitude = (day - dt) / 864e5 * 360 - 180
  return [longitude - solar.equationOfTime(t) / 4, solar.declination(t)]
}

export default function GlobeView({ onCountryClick, onCountryHover, globeRef: externalRef, onMobileCountryTap, route, zooming, onRouteLandedChange, selectedCodes = '', showControls = false }) {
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
          sunPosition: { value: new THREE.Vector2() },
          globeRotation: { value: new THREE.Vector2() },
        },
        vertexShader: dayNightShader.vertexShader,
        fragmentShader: dayNightShader.fragmentShader,
      })
      setGlobeMaterial(material)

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

  // While a slider is in use nothing else may restart auto-rotate
  const sliderHeldRef = useRef(false)
  const hoveringRef = useRef(false)
  function handleSliderUse() {
    clearTimeout(introTimerRef.current)
    globeRef.current.controls().autoRotate = false
  }
  function handleSliderRelease() {
    if (!globeRef.current) return
    globeRef.current.controls().autoRotate = !routeActiveRef.current && !hoveringRef.current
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
    globe.controls().autoRotate = !routeActiveRef.current
    globe.controls().autoRotateSpeed = 0.35
    globe.controls().enableZoom = true
    globe.controls().minDistance = 150
    globe.controls().maxDistance = 550
  }, [globeReady, globeData, globeRef])

  // Initial camera
  useEffect(() => {
    const globe = globeRef.current
    if (!globeReady || !globe || globeData.length === 0 || routeActiveRef.current) return
    introTimerRef.current = setTimeout(() => {
      globe.pointOfView({ lat: -14.2, lng: -51.9, altitude: 1.8 }, 1500)
    }, 600)
    return () => clearTimeout(introTimerRef.current)
  }, [globeReady, globeData, globeRef])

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

  const getCountryCode = useCallback((feat) => {
    const numericToAlpha2 = {
      '076': 'BR', '840': 'US', '484': 'MX', '032': 'AR',
      '276': 'DE', '250': 'FR', '392': 'JP', '356': 'IN',
      '156': 'CN', '826': 'GB', '124': 'CA', '036': 'AU',
      '620': 'PT', '380': 'IT', '724': 'ES',
    }
    return numericToAlpha2[String(feat?.id ?? '').padStart(3, '0')] || null
  }, [])

  // Render all faint inactive borders in a single batched draw call instead of ~285 separate LineSegments
  useEffect(() => {
    const globe = globeRef.current
    if (!globeReady || !globe || globeData.length === 0) return
    const scene = globe.scene()
    if (!scene) return
    const borders = buildInactiveBordersLine(globeData, getCountryCode)
    scene.add(borders)
    return () => {
      scene.remove(borders)
      borders.geometry.dispose()
      borders.material.dispose()
    }
  }, [globeReady, globeData, globeRef, getCountryCode])

  const getCountryData = useCallback((feat) => {
    const code = getCountryCode(feat)
    return countries.find(c => c.code === code) || null
  }, [getCountryCode])

  const hoveredId = hoveredFeat?.id

  const polygonCapMaterial = useCallback((feat) => {
    const code = getCountryCode(feat)
    const isHovered = feat.id === hoveredId
    const isActive = code ? ACTIVE_CODES.has(code) : false
    if (isActive && (isHovered || selectedCodes.includes(code))) {
      return getFlagMaterial(code, feat.geometry)
    }
    if (isHovered && !isActive) return HOVER_INACTIVE_CAP_MATERIAL
    return INVISIBLE_CAP_MATERIAL
  }, [hoveredId, selectedCodes, getCountryCode])

  const polygonStroke = useCallback((feat) => {
    const code = getCountryCode(feat)
    const isHovered = feat.id === hoveredId
    const isActive = code ? ACTIVE_CODES.has(code) : false
    if (isActive) {
      const highlighted = isHovered || selectedCodes.includes(code)
      return withAlpha(COUNTRY_ACCENTS[code], highlighted ? 1 : 0.75)
    }
    // Non-hovered inactive borders are rendered in one batched LineSegments object
    return isHovered ? 'rgba(255,255,255,0.3)' : null
  }, [getCountryCode, hoveredId, selectedCodes])

  const polygonAltitude = useCallback((feat) => {
    const isHovered = feat.id === hoveredId
    // ALL countries share the same base altitude now.
    // Only hover state changes altitude, and by a small amount.
    return isHovered ? 0.01 : 0.004
  }, [hoveredId])

  const handleHover = useCallback((feat) => {
    const globe = globeRef.current
    hoveringRef.current = Boolean(feat)
    if (globe) globe.controls().autoRotate = !feat && !routeActiveRef.current && !sliderHeldRef.current
    setHoveredFeat(feat || null)
    document.body.style.cursor = feat ? 'pointer' : 'default'
    if (onCountryHover) {
      const code = feat ? getCountryCode(feat) : null
      const data = code ? countries.find(c => c.code === code) : null
      onCountryHover(data || null)
    }
  }, [getCountryCode, onCountryHover])

  const isMobile = window.innerWidth < 768

  const handleClick = useCallback((feat) => {
    const data = getCountryData(feat)
    if (!data) return
    setTimeout(() => {
      if (globeRef.current && !routeActiveRef.current && !sliderHeldRef.current) globeRef.current.controls().autoRotate = true
    }, 100)
    if (isMobile && onMobileCountryTap) {
      onMobileCountryTap(data)
    } else {
      onCountryClick(data, globeRef.current)
    }
  }, [getCountryData, onCountryClick, onMobileCountryTap, isMobile])

  const polygonLabel = useCallback(feat => {
    const data = getCountryData(feat)
    if (!data) return ''
    const accent = COUNTRY_ACCENTS[data.code]
    const dotColor = data.active ? accent : '#666'
    const textColor = data.active ? '#e5e7eb' : '#666'
    const label = data.active ? 'Law library available' : 'Coming soon'
    const dot = data.active ? `<span style="color:${dotColor}">● </span>` : ''
    return `<div style="
      background:rgba(5,13,26,0.92);
      border:1px solid ${accent || 'rgba(96,165,250,0.4)'};
      border-radius:10px;padding:8px 14px;
      color:white;font-family:system-ui;font-size:13px;
      pointer-events:none;backdrop-filter:blur(8px)
    ">
      <span style="font-size:18px">${data.flag || ''}</span>
      <strong style="margin-left:8px">${data.name}</strong>
      <div style="color:${textColor};font-size:11px;margin-top:3px">${dot}${label}</div>
    </div>`
  }, [getCountryData])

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
