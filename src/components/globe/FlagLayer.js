import * as THREE from 'three'
import { flagGroups, toPoint } from './countryShapes'

// Lays flags over the countries they are asked for, each cut to its country's
// shape. A flag spreads out from the mouse, and fades when it is no longer wanted.

const RADIUS = 100.15 // just above the ground
const SPREAD_MS = 550
const FADE_MS = 220

const images = new Map()
function loadFlag(code) {
  if (!images.has(code)) {
    const image = new Image()
    image.src = `/flags/${code}.webp`
    images.set(code, image.decode().then(() => image).catch(error => {
      images.delete(code) // try again next time
      throw error
    }))
  }
  return images.get(code)
}

// Brazil's diamond belongs on the country's visual centre, not the middle of its
// bounding box. The green field fills the rest of the country.
function flagBox(code, index, box) {
  if (code !== 'BR' || index) return box
  const [lng, lat] = [-53, -10]
  const width = 17 / (8.3 / 20)
  const height = width * Math.cos((lat * Math.PI) / 180) * (14 / 20)
  return [lng - width / 2, lat - height / 2, lng + width / 2, lat + height / 2]
}

function drawFlag(image, code, index, { box, pieces }) {
  const [west, south, east, north] = box
  const scale = Math.min(2048 / Math.max(east - west, north - south), 160) // pixels per degree
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(4, Math.ceil((east - west) * scale))
  canvas.height = Math.max(4, Math.ceil((north - south) * scale))
  const g = canvas.getContext('2d')
  const x = lng => ((lng - west) / (east - west)) * canvas.width
  const y = lat => ((north - lat) / (north - south)) * canvas.height
  if (pieces.length) {
    g.beginPath()
    for (const { rings } of pieces) {
      for (const ring of rings) {
        ring.forEach(([lng, lat], i) => g[i ? 'lineTo' : 'moveTo'](x(lng), y(lat)))
        g.closePath()
      }
    }
    g.save()
    g.clip('evenodd')
  }
  if (code === 'BR' && !index) {
    g.fillStyle = '#229e45' // the flag's own green
    g.fillRect(0, 0, canvas.width, canvas.height)
  }
  const f = flagBox(code, index, box)
  g.drawImage(image, x(f[0]), y(f[3]), x(f[2]) - x(f[0]), y(f[1]) - y(f[3]))
  if (pieces.length) {
    g.restore()
    g.strokeStyle = 'rgba(255,255,255,0.75)'
    g.lineWidth = Math.max(1.5, canvas.width / 700)
    g.stroke()
  }
  return canvas
}

// A curved sheet that covers the box
function sheet([west, south, east, north]) {
  const columns = Math.max(2, Math.ceil((east - west) / 2))
  const rows = Math.max(2, Math.ceil((north - south) / 2))
  const [positions, uvs, indices] = [[], [], []]
  for (let r = 0; r <= rows; r++) {
    for (let c = 0; c <= columns; c++) {
      toPoint(south + ((north - south) * r) / rows, west + ((east - west) * c) / columns, RADIUS, positions)
      uvs.push(c / columns, r / rows)
      if (r < rows && c < columns) {
        const i = r * (columns + 1) + c
        indices.push(i, i + 1, i + columns + 2, i, i + columns + 2, i + columns + 1)
      }
    }
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  geometry.setIndex(indices)
  return geometry
}

const VERTEX = `
  varying vec3 vWorld;
  varying vec2 vUv;
  void main() {
    vUv = uv;
    vWorld = position;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`
const FRAGMENT = `
  uniform sampler2D map; // premultiplied alpha
  uniform vec3 sun;
  uniform vec3 origin;
  uniform float reach;
  uniform float strength;
  varying vec3 vWorld;
  varying vec2 vUv;
  void main() {
    vec3 normal = normalize(vWorld);
    float spread = 1.0 - smoothstep(reach * 0.8, reach, distance(normal, origin));
    float light = mix(0.62, 1.0, smoothstep(-0.14, 0.3, dot(normal, sun)));
    vec4 flag = texture2D(map, vUv);
    flag.rgb *= light;
    gl_FragColor = flag * spread * strength * 0.9;
  }
`

const unit = (lat, lng) => new THREE.Vector3(...toPoint(lat, lng, 1))

export default class FlagLayer {
  constructor(scene, pieces, sun, still) {
    Object.assign(this, { scene, pieces, sun, still, shown: new Map(), leaving: new Set(), frame: 0 })
  }

  // Shows exactly these countries. `origin` is where the mouse is, if it is on one of them.
  show(codes, origin) {
    for (const [code, entry] of this.shown) {
      if (codes.includes(code)) continue
      this.shown.delete(code)
      if (entry.meshes) this.leaving.add(entry)
    }
    for (const code of codes) {
      if (this.shown.has(code)) continue
      const entry = { code, meshes: null, spread: this.still ? 1 : 0, strength: 1 }
      this.shown.set(code, entry)
      loadFlag(code)
        .then(image => { if (this.shown.get(code) === entry) this.build(entry, image, origin) })
        .catch(error => console.error(`Flag ${code} failed to load:`, error))
    }
    this.run()
  }

  build(entry, image, origin) {
    entry.meshes = flagGroups(this.pieces, entry.code).map((group, index) => {
      const [west, south, east, north] = group.box
      const map = new THREE.CanvasTexture(drawFlag(image, entry.code, index, group))
      map.premultiplyAlpha = true
      map.anisotropy = 16
      const center = unit((south + north) / 2, (west + east) / 2)
      const corners = [[south, west], [south, east], [north, west], [north, east], [(south + north) / 2, west], [(south + north) / 2, east]]
      const size = from => 1.3 * Math.max(...corners.map(c => unit(...c).distanceTo(from)))
      // Parts far from the mouse open from their own centre
      const mouse = origin && unit(origin.lat, origin.lng)
      const from = mouse && mouse.distanceTo(center) < size(center) ? mouse : center
      const mesh = new THREE.Mesh(sheet(group.box), new THREE.ShaderMaterial({
        uniforms: {
          map: { value: map },
          sun: this.sun,
          origin: { value: from },
          reach: { value: 0 },
          strength: { value: 1 },
        },
        vertexShader: VERTEX,
        fragmentShader: FRAGMENT,
        transparent: true,
        premultipliedAlpha: true,
        depthWrite: false,
      }))
      mesh.userData.reach = size(from)
      mesh.renderOrder = -2 // over the clouds, under the borders and routes
      mesh.raycast = () => {} // the mouse goes through to the globe
      this.scene.add(mesh)
      return mesh
    })
    this.apply(entry)
    this.run()
  }

  apply({ meshes, spread, strength }) {
    for (const { material, userData } of meshes) {
      material.uniforms.reach.value = userData.reach * 1.25 * (1 - (1 - spread) ** 2)
      material.uniforms.strength.value = strength
    }
  }

  run() {
    if (this.frame) return
    let last = performance.now()
    const step = now => {
      const passed = Math.max(0, now - last)
      last = now
      let busy = false
      for (const entry of this.shown.values()) {
        if (!entry.meshes || entry.spread >= 1) continue
        entry.spread = Math.min(1, entry.spread + passed / SPREAD_MS)
        this.apply(entry)
        busy = true
      }
      for (const entry of this.leaving) {
        entry.strength -= passed / FADE_MS
        if (entry.strength > 0) this.apply(entry)
        else this.remove(entry)
        busy = true
      }
      this.frame = busy ? requestAnimationFrame(step) : 0
    }
    this.frame = requestAnimationFrame(step)
  }

  remove(entry) {
    this.leaving.delete(entry)
    for (const mesh of entry.meshes ?? []) {
      this.scene.remove(mesh)
      mesh.geometry.dispose()
      mesh.material.uniforms.map.value.dispose()
      mesh.material.dispose()
    }
  }

  dispose() {
    cancelAnimationFrame(this.frame)
    for (const entry of [...this.shown.values(), ...this.leaving]) this.remove(entry)
    this.shown.clear()
  }
}
