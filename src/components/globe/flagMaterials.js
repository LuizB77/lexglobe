import * as THREE from 'three'

// Public domain flags from Wikimedia Commons (PNG renders of the official SVGs)
const FLAG_URLS = {
  BR: '/flags/br.png',
  PT: '/flags/pt.png',
  ES: '/flags/es.png',
  US: '/flags/us.png',
}

const FLAG_OPACITY = 0.3

// The flag is placed by longitude/latitude, not by the cap's own UVs, so it
// spans the mainland once however the country is split into polygons.
// Anything outside the mainland box (Alaska, Hawaii, islands) stays clear.
const vertexShader = `
  varying vec3 vPosition;
  void main() {
    vPosition = position;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`
const fragmentShader = `
  uniform sampler2D flag;
  uniform vec4 bounds; // west, south, east, north in degrees
  varying vec3 vPosition;
  void main() {
    vec3 p = normalize(vPosition);
    float lat = degrees(asin(p.y));
    float lng = mod(270.0 - degrees(atan(p.z, p.x)), 360.0) - 180.0;
    vec2 uv = (vec2(lng, lat) - bounds.xy) / (bounds.zw - bounds.xy);
    if (any(lessThan(uv, vec2(-0.001))) || any(greaterThan(uv, vec2(1.001)))) discard;
    gl_FragColor = vec4(texture2D(flag, uv).rgb, ${FLAG_OPACITY});
  }
`

// Bounding box of the country's largest polygon
function mainlandBounds({ type, coordinates }) {
  const polygons = type === 'Polygon' ? [coordinates] : coordinates
  let best = null
  let bestArea = -1
  for (const [outline] of polygons) {
    const lngs = outline.map(p => p[0])
    const lats = outline.map(p => p[1])
    const box = [Math.min(...lngs), Math.min(...lats), Math.max(...lngs), Math.max(...lats)]
    const area = (box[2] - box[0]) * (box[3] - box[1])
    if (area > bestArea) {
      best = box
      bestArea = area
    }
  }
  return best
}

const cache = new Map()

// One material per country, created (and its flag fetched) on first use.
// It stays hidden until the image has arrived.
export function getFlagMaterial(code, geometry) {
  let material = cache.get(code)
  if (material) return material

  material = new THREE.ShaderMaterial({
    uniforms: {
      flag: { value: null },
      bounds: { value: new THREE.Vector4(...mainlandBounds(geometry)) },
    },
    vertexShader,
    fragmentShader,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    visible: false,
  })
  cache.set(code, material)

  new THREE.TextureLoader().load(
    FLAG_URLS[code],
    texture => {
      texture.anisotropy = 16
      material.uniforms.flag.value = texture
      material.visible = true
    },
    undefined,
    err => {
      cache.delete(code) // try again next time
      console.error(`Flag failed to load: ${code}`, err)
    },
  )
  return material
}
