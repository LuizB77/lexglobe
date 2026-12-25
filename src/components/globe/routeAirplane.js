import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

// A small airliner that points along +Z with +Y up. It is one mesh, so it costs
// a single draw, and it has its own soft light, so it reads by day and by night.

const WHITE = 0xffffff
const GREY = 0xc3cfdc
const BLUE = 0x3f7fc4

// A flat part drawn from above: x to the side, y to the front
function flat(points, thickness, color, place) {
  const shape = new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y)))
  const geometry = new THREE.ExtrudeGeometry(shape, { depth: thickness, bevelEnabled: false })
  geometry.rotateX(Math.PI / 2)
  return paint(geometry, color, place)
}

function paint(source, color, place = [0, 0, 0]) {
  const geometry = source.index ? source.toNonIndexed() : source
  if (geometry !== source) source.dispose()
  geometry.translate(...place)
  const { r, g, b } = new THREE.Color().setHex(color, THREE.LinearSRGBColorSpace) // drawn as is
  const count = geometry.attributes.position.count
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: count }, () => [r, g, b]).flat(), 3))
  return geometry
}

const mirrored = points => points.map(([x, y]) => [-x, y]).reverse()

function buildGeometry() {
  // The body from tail to nose: [radius, position]
  const outline = [[0.001, -1.12], [0.045, -1.02], [0.1, -0.72], [0.135, -0.4], [0.14, 0.62], [0.125, 0.8], [0.085, 0.95], [0.035, 1.04], [0.001, 1.06]]
  const body = new THREE.LatheGeometry(outline.map(([r, z]) => new THREE.Vector2(r, z)), 16)
  body.rotateX(Math.PI / 2)

  const wing = [[0.08, 0.36], [1.2, -0.36], [1.2, -0.52], [0.42, -0.2], [0.08, -0.16]]
  const tail = [[0.03, -0.74], [0.46, -1.02], [0.46, -1.13], [0.03, -1.0]]
  const engine = () => {
    const geometry = new THREE.CylinderGeometry(0.06, 0.048, 0.3, 10)
    geometry.rotateX(Math.PI / 2)
    return geometry
  }
  const fin = new THREE.ExtrudeGeometry(
    new THREE.Shape([[-0.68, 0.06], [-0.98, 0.46], [-1.12, 0.46], [-1.04, 0.04]].map(([z, y]) => new THREE.Vector2(-z, y))),
    { depth: 0.03, bevelEnabled: false },
  )
  fin.rotateY(Math.PI / 2)

  const parts = [
    paint(body, WHITE),
    flat(wing, 0.035, GREY, [0, -0.02, 0]),
    flat(mirrored(wing), 0.035, GREY, [0, -0.02, 0]),
    flat(tail, 0.028, GREY, [0, 0.05, 0]),
    flat(mirrored(tail), 0.028, GREY, [0, 0.05, 0]),
    paint(engine(), BLUE, [0.42, -0.1, 0.16]),
    paint(engine(), BLUE, [-0.42, -0.1, 0.16]),
    paint(fin, BLUE, [-0.015, 0, 0]),
  ]
  const merged = mergeGeometries(parts)
  parts.forEach(part => part.dispose())
  return merged
}

export function createAirplane() {
  return new THREE.Mesh(buildGeometry(), new THREE.ShaderMaterial({
    vertexColors: true,
    side: THREE.DoubleSide,
    vertexShader: `
      varying vec3 vColor;
      varying float vLight;
      void main() {
        vColor = color;
        vLight = 0.72 + 0.28 * dot(normal, normalize(vec3(0.45, 1.0, 0.35)));
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      varying vec3 vColor;
      varying float vLight;
      void main() { gl_FragColor = vec4(vColor * vLight, 1.0); }
    `,
  }))
}

const [ahead, up, right, basis] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Matrix4()]

// Puts the plane at `u` of the curve's length, nose forward. `climb` is 1 in full flight.
export function placeAirplane(plane, curve, u, climb) {
  curve.getPointAt(u, plane.position)
  curve.getTangentAt(u, ahead)
  right.crossVectors(up.copy(plane.position).normalize(), ahead).normalize()
  up.crossVectors(ahead, right)
  plane.quaternion.setFromRotationMatrix(basis.makeBasis(right, up, ahead))
  plane.rotateZ(0.16 * climb * Math.sin(u * Math.PI * 4)) // a gentle sway of the wings
}
