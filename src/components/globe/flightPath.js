import * as THREE from 'three'
import { createAirplane, placeAirplane } from './routeAirplane'

// Everything drawn for a route: the glowing line, a dot at each end, and the
// plane with its shadow. `place(u)` moves all of it to one point of the trip, so
// the plane can never drift away from the end of its line.

const GLOBE_RADIUS = 100 // globe.gl's world units
const LINE_POINTS = 200
const LINE_WIDTH = 3.4 // of the whole glow; the bright core is much thinner

// The line is a flat ribbon that turns to face the camera
const LINE_VERTEX = `
  attribute vec3 ahead;
  attribute float side;
  attribute float along;
  uniform float width;
  varying float vSide;
  varying float vAlong;
  void main() {
    vSide = side;
    vAlong = along;
    vec4 view = modelViewMatrix * vec4(position, 1.0);
    vec3 forward = (modelViewMatrix * vec4(ahead, 0.0)).xyz;
    vec3 across = normalize(cross(forward, view.xyz));
    view.xyz += across * side * width * 0.5;
    gl_Position = projectionMatrix * view;
  }
`
const LINE_FRAGMENT = `
  uniform float head;  // how much of the line is drawn, 0 to 1
  uniform float trail; // 1 in flight, fades to 0 after landing
  varying float vSide;
  varying float vAlong;
  void main() {
    if (vAlong > head) discard;
    float d = abs(vSide);
    float fresh = trail * exp(-(head - vAlong) * 9.0); // brightest right behind the plane
    float core = 1.0 - smoothstep(0.05, 0.11, d);
    float glow = pow(1.0 - d, 2.6) * (0.34 + 0.4 * fresh);
    float alpha = max(core * (0.86 + 0.14 * fresh), glow);
    vec3 color = mix(vec3(0.47, 0.66, 0.86), vec3(0.96, 0.98, 1.0), max(core, fresh * 0.6));
    gl_FragColor = vec4(color, alpha);
  }
`

function createLine(curve, width) {
  const [positions, directions, sides, alongs, indices] = [[], [], [], [], []]
  for (let i = 0; i <= LINE_POINTS; i++) {
    const u = i / LINE_POINTS
    const point = curve.getPointAt(u)
    const ahead = curve.getTangentAt(u)
    for (const side of [-1, 1]) {
      positions.push(point.x, point.y, point.z)
      directions.push(ahead.x, ahead.y, ahead.z)
      sides.push(side)
      alongs.push(u)
    }
    if (i < LINE_POINTS) {
      const a = i * 2
      indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2)
    }
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('ahead', new THREE.Float32BufferAttribute(directions, 3))
  geometry.setAttribute('side', new THREE.Float32BufferAttribute(sides, 1))
  geometry.setAttribute('along', new THREE.Float32BufferAttribute(alongs, 1))
  geometry.setIndex(indices)
  return new THREE.Mesh(geometry, new THREE.ShaderMaterial({
    uniforms: { head: { value: 0 }, trail: { value: 1 }, width: { value: width } },
    vertexShader: LINE_VERTEX,
    fragmentShader: LINE_FRAGMENT,
    side: THREE.DoubleSide,
    transparent: true,
    depthWrite: false,
  }))
}

function radialTexture(stops) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 64
  const context = canvas.getContext('2d')
  const gradient = context.createRadialGradient(32, 32, 0, 32, 32, 32)
  for (const [at, color] of stops) gradient.addColorStop(at, color)
  context.fillStyle = gradient
  context.fillRect(0, 0, 64, 64)
  return new THREE.CanvasTexture(canvas)
}

const clamp = x => Math.min(1, Math.max(0, x))
const smooth = x => clamp(x) ** 2 * (3 - 2 * clamp(x))
const popOut = x => 1 + 2.2 * (clamp(x) - 1) ** 3 + 1.2 * (clamp(x) - 1) ** 2 // grows a little too far, then settles

class RouteCurve extends THREE.Curve {
  constructor(route) {
    super()
    this.route = route
    this.arcLengthDivisions = 400
  }
  getPoint(t, target = new THREE.Vector3()) {
    return target.set(...this.route.pointAt(t)).multiplyScalar(GLOBE_RADIUS)
  }
}

export default class FlightPath {
  constructor(route, zoom) {
    const curve = new RouteCurve(route)
    this.curve = curve
    this.zoom = zoom
    this.group = new THREE.Group()

    this.line = createLine(curve, LINE_WIDTH * zoom)
    this.glow = radialTexture([[0, 'rgba(245,250,255,1)'], [0.22, 'rgba(210,228,245,0.95)'], [0.45, 'rgba(107,140,174,0.45)'], [1, 'rgba(107,140,174,0)']])
    this.dots = [0, 1].map(end => {
      const dot = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.glow, depthWrite: false }))
      curve.getPoint(end, dot.position)
      return dot
    })

    this.plane = createAirplane()
    this.shade = radialTexture([[0, 'rgba(0,0,0,0.5)'], [0.5, 'rgba(0,0,0,0.22)'], [1, 'rgba(0,0,0,0)']])
    this.shadow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: this.shade, transparent: true, depthWrite: false }))

    const parts = [this.shadow, this.line, ...this.dots, this.plane]
    parts.forEach((part, i) => {
      part.renderOrder = i + 1
      part.raycast = () => {} // the mouse goes through to the globe
      part.frustumCulled = false
      this.group.add(part)
    })
  }

  // `u` is the part of the distance flown. `landed` runs from 0 to 1 after touchdown.
  place(u, camera, landed = 0) {
    const { line, dots, plane, shadow, zoom, curve } = this
    line.material.uniforms.head.value = u
    line.material.uniforms.trail.value = 1 - landed
    dots[0].scale.setScalar(4 * zoom)
    dots[1].scale.setScalar(Math.max(0.001, 4 * zoom * popOut(landed)))
    dots[1].visible = landed > 0

    const climb = Math.min(smooth(u / 0.16), smooth((1 - u) / 0.16))
    placeAirplane(plane, curve, u, climb)
    // Small on the ground and full size in the air. It shrinks less than the globe does
    // when the camera backs away, so it stays easy to follow on long routes.
    const size = Math.min(5, 0.05 * camera.position.distanceTo(plane.position) ** 0.8) * (0.6 + 0.4 * climb)
    plane.scale.setScalar(size)

    // The higher the plane, the larger and fainter its shadow
    shadow.position.copy(plane.position).setLength(GLOBE_RADIUS * 1.006)
    shadow.lookAt(shadow.position.clone().multiplyScalar(2))
    shadow.scale.setScalar(size * (2.2 + climb))
    shadow.material.opacity = 1 - 0.45 * climb
  }

  dispose() {
    this.group.removeFromParent()
    for (const { geometry, material } of [this.line, this.shadow, this.plane]) {
      geometry.dispose()
      material.dispose()
    }
    for (const dot of this.dots) dot.material.dispose() // sprites share one geometry
    this.glow.dispose()
    this.shade.dispose()
  }
}
