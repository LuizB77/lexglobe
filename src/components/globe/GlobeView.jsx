import { useEffect, useRef, useState, useCallback } from 'react'
import Globe from 'react-globe.gl'
import * as THREE from 'three'
import * as solar from 'solar-calculator'
import countries from '../../data/countries.json'
import useRouteArc from './useRouteArc'

const ACTIVE_CODES = new Set(
  countries.filter(c => c.active).map(c => c.code)
)

const EARTH_DAY_TEXTURE = 'https://cdn.jsdelivr.net/npm/three-globe/example/img/earth-blue-marble.jpg'
const EARTH_NIGHT_TEXTURE = 'https://cdn.jsdelivr.net/npm/three-globe/example/img/earth-night.jpg'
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
      float blendFactor = smoothstep(-0.1, 0.1, intensity);
      gl_FragColor = mix(nightColor, dayColor, blendFactor);
    }
  `
}

function sunPosAt(dt) {
  const day = new Date(+dt).setUTCHours(0, 0, 0, 0)
  const t = solar.century(dt)
  const longitude = (day - dt) / 864e5 * 360 - 180
  return [longitude - solar.equationOfTime(t) / 4, solar.declination(t)]
}

export default function GlobeView({ onCountryClick, onCountryHover, globeRef: externalRef, onMobileCountryTap, route, zooming, onRouteLandedChange }) {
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

  // Load day/night textures and build shader material once
  useEffect(() => {
    const loader = new THREE.TextureLoader()
    loader.crossOrigin = 'anonymous'
    Promise.all([
      loader.loadAsync(EARTH_DAY_TEXTURE),
      loader.loadAsync(EARTH_NIGHT_TEXTURE),
    ]).then(([dayTexture, nightTexture]) => {
      const material = new THREE.ShaderMaterial({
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
    })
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
  const handleGlobeReady = useCallback(() => setGlobeReady(true), [])
  const routeActive = Boolean(route?.from && route?.to && route.from !== route.to)
  const routeActiveRef = useRef(routeActive)
  const introTimerRef = useRef()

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

  const arcProps = useRouteArc(globeRef, route, globeReady, zooming, onRouteLandedChange)

  // Globe controls
  useEffect(() => {
    const globe = globeRef.current
    if (!globe || globeData.length === 0) return
    globe.controls().autoRotate = !routeActiveRef.current
    globe.controls().autoRotateSpeed = 0.35
    globe.controls().enableZoom = true
    globe.controls().minDistance = 150
    globe.controls().maxDistance = 550
  }, [globeData])

  // Initial camera
  useEffect(() => {
    const globe = globeRef.current
    if (!globe || globeData.length === 0 || routeActiveRef.current) return
    introTimerRef.current = setTimeout(() => {
      globe.pointOfView({ lat: -14.2, lng: -51.9, altitude: 1.8 }, 1500)
    }, 600)
    return () => clearTimeout(introTimerRef.current)
  }, [globeData])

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

  const getCountryData = useCallback((feat) => {
    const code = getCountryCode(feat)
    return countries.find(c => c.code === code) || null
  }, [getCountryCode])

  const hoveredId = hoveredFeat?.id

  const polygonCapColor = useCallback((feat) => {
    const code = getCountryCode(feat)
    const isHovered = feat.id === hoveredId
    const isActive = code ? ACTIVE_CODES.has(code) : false
    if (isHovered && isActive) return 'rgba(180, 230, 200, 0.35)'
    if (isHovered && !isActive) return 'rgba(255, 255, 255, 0.12)'
    // Fully transparent for inactive, non-hovered — combined
    // with 0 altitude this means no geometry distortion at all
    return 'rgba(0, 0, 0, 0)'
  }, [hoveredId, getCountryCode])

  const polygonStroke = useCallback((feat) => {
    const code = getCountryCode(feat)
    const isHovered = feat.id === hoveredId
    const isActive = code ? ACTIVE_CODES.has(code) : false
    if (isActive) {
      return isHovered
        ? 'rgba(180, 230, 200, 0.9)'
        : 'rgba(150, 200, 255, 0.75)'
    }
    // Inactive countries: very faint border, only slightly
    // brighter on hover, no altitude change accompanying it
    return isHovered ? 'rgba(255,255,255,0.3)' : 'rgba(255,255,255,0.06)'
  }, [getCountryCode, hoveredId])

  const polygonAltitude = useCallback((feat) => {
    const isHovered = feat.id === hoveredId
    // ALL countries share the same base altitude now.
    // Only hover state changes altitude, and by a small amount.
    return isHovered ? 0.01 : 0.004
  }, [hoveredId])

  const handleHover = useCallback((feat) => {
    const globe = globeRef.current
    if (globe) globe.controls().autoRotate = !feat && !routeActiveRef.current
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
      if (globeRef.current && !routeActiveRef.current) globeRef.current.controls().autoRotate = true
    }, 100)
    if (isMobile && onMobileCountryTap) {
      onMobileCountryTap(data)
    } else {
      onCountryClick(data, globeRef.current)
    }
  }, [getCountryData, onCountryClick, onMobileCountryTap, isMobile])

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
        atmosphereColor="#6ba8d8"
        atmosphereAltitude={0.15}
        polygonsData={globeData}
        polygonGeoJsonGeometry={feat => feat.geometry}
        polygonCapColor={polygonCapColor}
        polygonSideColor={() => 'rgba(0,0,0,0)'}
        polygonStrokeColor={polygonStroke}
        polygonAltitude={polygonAltitude}
        polygonsTransitionDuration={300}
        polygonCapCurvatureResolution={5}
        onPolygonHover={handleHover}
        onPolygonClick={handleClick}
        onZoom={handleZoom}
        polygonLabel={feat => {
          const data = getCountryData(feat)
          if (!data) return ''
          const dotColor = data.active ? '#60a5fa' : '#666'
          const label = data.active ? '● Law library available' : 'Coming soon'
          return `<div style="
            background:rgba(5,13,26,0.92);
            border:1px solid rgba(96,165,250,0.4);
            border-radius:10px;padding:8px 14px;
            color:white;font-family:system-ui;font-size:13px;
            pointer-events:none;backdrop-filter:blur(8px)
          ">
            <span style="font-size:18px">${data.flag||''}</span>
            <strong style="margin-left:8px">${data.name}</strong>
            <div style="color:${dotColor};font-size:11px;margin-top:3px">${label}</div>
          </div>`
        }}
      />
    </div>
  )
}
