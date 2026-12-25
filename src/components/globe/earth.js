import * as THREE from 'three'
import * as solar from 'solar-calculator'
import { toPoint } from './countryShapes'

// A realistic Earth, lit from where the sun is right now: day and night sides,
// mountain shading, sun glint on water, and drifting clouds that cast shadows.

// Direction of the sun, on the globe's own axes
export function sunDirection(date = new Date()) {
  const day = new Date(date).setUTCHours(0, 0, 0, 0)
  const t = solar.century(date)
  const lng = (day - date) / 864e5 * 360 - 180 - solar.equationOfTime(t) / 4
  return new THREE.Vector3(...toPoint(solar.declination(t), lng, 1))
}

const VERTEX = `
  varying vec3 vWorld;
  varying vec2 vUv;
  void main() {
    vUv = uv;
    vec4 world = modelMatrix * vec4(position, 1.0);
    vWorld = world.xyz;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`

const SURFACE = `
  uniform sampler2D dayTexture;
  uniform sampler2D nightTexture;
  uniform sampler2D reliefTexture; // red: height, green: water
  uniform sampler2D cloudTexture;
  uniform float cloudShift;
  uniform vec3 sun;
  varying vec3 vWorld;
  varying vec2 vUv;

  void main() {
    vec3 normal = normalize(vWorld);
    vec3 view = normalize(cameraPosition - vWorld);
    vec3 east = normalize(cross(vec3(0.0, 1.0, 0.0), normal));
    vec3 north = cross(normal, east);
    float stretch = max(0.15, length(normal.xz));

    // Mountains: tilt the surface along the slope of the height map
    vec2 e = vec2(1.0 / 2048.0, 1.0 / 1024.0);
    vec4 ground = texture2D(reliefTexture, vUv);
    float slopeEast = 2.0 * (texture2D(reliefTexture, vUv + vec2(e.x, 0.0)).r - ground.r);
    float slopeNorth = 2.0 * (texture2D(reliefTexture, vUv + vec2(0.0, e.y)).r - ground.r);
    vec3 bumped = normalize(normal - 3.0 * (east * slopeEast / stretch + north * slopeNorth));

    float height = dot(normal, sun);
    float daylight = smoothstep(-0.14, 0.22, height);
    float relief = clamp(1.0 + 1.5 * (dot(bumped, sun) - height), 0.45, 1.6);

    // A cloud's shadow falls on the side away from the sun
    vec2 toSun = vec2(dot(sun, east) / stretch * 0.5, dot(sun, north)) * 0.004;
    float shadow = texture2D(cloudTexture, vUv + vec2(cloudShift, 0.0) + toSun).r;

    vec3 day = texture2D(dayTexture, vUv).rgb;
    day *= relief * (0.42 + 0.78 * sqrt(max(height, 0.0))) * (1.0 - 0.5 * shadow);
    // Low sun turns the light warm along the edge of night
    float dusk = daylight * (1.0 - smoothstep(0.05, 0.4, height));
    day *= mix(vec3(1.0), vec3(1.18, 0.86, 0.66), dusk);

    // Black Marble paints unlit land violet-gray: make it neutral, leave the
    // darker ocean alone, and warm up the city lights
    vec3 night = texture2D(nightTexture, vUv).rgb;
    float luma = dot(night, vec3(0.2126, 0.7152, 0.0722));
    vec3 unlit = mix(night, vec3(luma), smoothstep(0.07, 0.12, night.b));
    night = mix(unlit, night * vec3(1.0, 0.88, 0.66), smoothstep(0.18, 0.45, night.r));

    vec3 color = mix(night, day, daylight);

    float water = ground.g;
    float mirror = max(dot(normal, normalize(sun + view)), 0.0);
    float glint = 0.3 * pow(mirror, 90.0) + 0.1 * pow(mirror, 14.0);
    color += vec3(1.0, 0.93, 0.8) * glint * water * daylight * (1.0 - shadow);

    // The air thickens toward the edge of the disc
    float edge = pow(1.0 - max(dot(normal, view), 0.0), 3.0);
    color = mix(color, vec3(0.36, 0.62, 1.0), edge * (0.08 + 0.6 * daylight));
    gl_FragColor = vec4(color, 1.0);
  }
`

const CLOUDS = `
  uniform sampler2D cloudTexture;
  uniform float cloudShift;
  uniform vec3 sun;
  varying vec3 vWorld;
  varying vec2 vUv;
  void main() {
    vec3 normal = normalize(vWorld);
    vec3 view = normalize(cameraPosition - vWorld);
    float height = dot(normal, sun);
    float daylight = smoothstep(-0.14, 0.22, height);
    float cloud = texture2D(cloudTexture, vUv + vec2(cloudShift, 0.0)).r;
    vec3 light = mix(vec3(1.0, 0.8, 0.66), vec3(1.0), smoothstep(0.05, 0.4, height));
    float facing = smoothstep(0.0, 0.35, dot(normal, view)); // no hard rim at the edge
    float alpha = cloud * 0.8 * facing * mix(0.06, 1.0, daylight);
    gl_FragColor = vec4(light * (0.12 + 0.88 * daylight), alpha);
  }
`

const loader = new THREE.TextureLoader()
async function loadTexture(name, wrap) {
  const texture = await loader.loadAsync(`/textures/${name}`)
  texture.anisotropy = 4
  await texture.image.decode?.() // away from the main thread, so the globe keeps moving
  if (wrap) texture.wrapS = THREE.RepeatWrapping
  return texture
}
const blank = () => new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1)

// Starts with small textures, then swaps in the sharp ones as they arrive
export async function createEarth({ small, still }) {
  const [day, night] = await Promise.all(['earth-day-low.jpg', 'earth-night-low.jpg'].map(name => loadTexture(name)))
  const empty = blank()
  empty.needsUpdate = true
  const shared = {
    sun: { value: sunDirection() },
    cloudTexture: { value: empty },
    cloudShift: { value: 0 },
  }
  const surface = new THREE.ShaderMaterial({
    uniforms: {
      ...shared,
      dayTexture: { value: day },
      nightTexture: { value: night },
      reliefTexture: { value: empty },
    },
    vertexShader: VERTEX,
    fragmentShader: SURFACE,
  })
  const clouds = new THREE.Mesh(
    new THREE.SphereGeometry(100.5, 96, 64),
    new THREE.ShaderMaterial({ uniforms: shared, vertexShader: VERTEX, fragmentShader: CLOUDS, transparent: true, depthWrite: false }),
  )
  clouds.rotation.y = -Math.PI / 2
  clouds.renderOrder = -3
  clouds.raycast = () => {} // the mouse goes through to the globe
  clouds.onBeforeRender = () => {
    if (!still) shared.cloudShift.value = -(performance.now() / 1.5e7) % 1
  }

  let disposed = false
  let busy = false
  // Sending a large picture to the graphics card stops the globe for a moment, so not in a flight
  const quiet = async () => { while (busy && !disposed) await new Promise(resolve => setTimeout(resolve, 200)) }
  const swap = async (uniform, name, wrap) => {
    try {
      const texture = await loadTexture(name, wrap)
      await quiet()
      if (disposed) return texture.dispose()
      const old = uniform.value
      uniform.value = texture
      if (old !== empty) old.dispose()
    } catch (error) {
      console.error(`${name} failed to load:`, error)
    }
  }
  const { dayTexture, nightTexture, reliefTexture } = surface.uniforms
  swap(shared.cloudTexture, `earth-clouds-${small ? '2k' : '4k'}.webp`, true)
  swap(reliefTexture, 'earth-relief-2k.webp', true)
  swap(dayTexture, `earth-day-${small ? '4k' : '8k'}.jpg`)
  swap(nightTexture, 'earth-night-4k.jpg')

  return {
    surface,
    clouds,
    sun: shared.sun,
    setBusy(value) { busy = value },
    dispose() {
      disposed = true
      for (const { value } of [shared.cloudTexture, dayTexture, nightTexture, reliefTexture]) value.dispose()
      surface.dispose()
      clouds.geometry.dispose()
      clouds.material.dispose()
    },
  }
}
