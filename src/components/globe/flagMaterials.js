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
  uniform bool fillOutside; // repeat the flag's edge color beyond the bounds
  varying vec3 vPosition;
  void main() {
    vec3 p = normalize(vPosition);
    float lat = degrees(asin(p.y));
    float lng = mod(270.0 - degrees(atan(p.z, p.x)), 360.0) - 180.0;
    vec2 uv = (vec2(lng, lat) - bounds.xy) / (bounds.zw - bounds.xy);
    if (!fillOutside && (any(lessThan(uv, vec2(-0.001))) || any(greaterThan(uv, vec2(1.001))))) discard;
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

// Brazil's diamond belongs on the country's visual center, not the middle of its
// bounding box. The flag keeps its own shape, sized so the diamond's tips land
// near the borders, and its green edge pixels repeat out to the rest of the country.
function brazilBounds() {
  const [lng, lat] = [-53, -10] // visual center
  const diamondHalfWidth = 17 // degrees of longitude
  const width = diamondHalfWidth / (8.3 / 20) // the diamond is 16.6 of 20 flag units wide
  const height = width * Math.cos(lat * Math.PI / 180) * (14 / 20)
  return [lng - width / 2, lat - height / 2, lng + width / 2, lat + height / 2]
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
      bounds: { value: new THREE.Vector4(...(code === 'BR' ? brazilBounds() : mainlandBounds(geometry))) },
      fillOutside: { value: code === 'BR' },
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
