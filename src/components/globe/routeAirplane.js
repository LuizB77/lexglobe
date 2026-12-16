import * as THREE from 'three'

/**
 * Builds a small solid-white airplane mesh aligned with +Z forward and +Y up.
 */
export function createAirplaneMesh() {
  const group = new THREE.Group()
  const material = new THREE.MeshBasicMaterial({ color: 0xffffff })

  const fuselageGeo = new THREE.CylinderGeometry(0.11, 0.13, 1.3, 10)
  fuselageGeo.rotateX(Math.PI / 2)
  const fuselage = new THREE.Mesh(fuselageGeo, material)

  const noseGeo = new THREE.ConeGeometry(0.11, 0.42, 10)
  noseGeo.rotateX(Math.PI / 2)
  const nose = new THREE.Mesh(noseGeo, material)
  nose.position.set(0, 0, 0.86)

  const tailConeGeo = new THREE.ConeGeometry(0.13, 0.45, 10)
  tailConeGeo.rotateX(-Math.PI / 2)
  const tailCone = new THREE.Mesh(tailConeGeo, material)
  tailCone.position.set(0, 0, -0.87)

  const wingShape = new THREE.Shape()
  wingShape.moveTo(0, 0.28)
  wingShape.lineTo(1.15, -0.24)
  wingShape.lineTo(1.15, -0.44)
  wingShape.lineTo(0, -0.14)
  wingShape.lineTo(-1.15, -0.44)
  wingShape.lineTo(-1.15, -0.24)
  wingShape.closePath()
  const wingGeo = new THREE.ExtrudeGeometry(wingShape, { depth: 0.04, bevelEnabled: false })
  wingGeo.rotateX(Math.PI / 2)
  const wings = new THREE.Mesh(wingGeo, material)
  wings.position.set(0, 0.02, 0.1)

  const hTailShape = new THREE.Shape()
  hTailShape.moveTo(0, 0.12)
  hTailShape.lineTo(0.45, -0.1)
  hTailShape.lineTo(0.45, -0.2)
  hTailShape.lineTo(0, -0.05)
  hTailShape.lineTo(-0.45, -0.2)
  hTailShape.lineTo(-0.45, -0.1)
  hTailShape.closePath()
  const hTailGeo = new THREE.ExtrudeGeometry(hTailShape, { depth: 0.03, bevelEnabled: false })
  hTailGeo.rotateX(Math.PI / 2)
  const hTail = new THREE.Mesh(hTailGeo, material)
  hTail.position.set(0, 0.02, -0.78)

  const vFinShape = new THREE.Shape()
  vFinShape.moveTo(-0.08, 0)
  vFinShape.lineTo(0.14, 0)
  vFinShape.lineTo(-0.04, 0.36)
  vFinShape.lineTo(-0.18, 0.36)
  vFinShape.closePath()
  const vFinGeo = new THREE.ExtrudeGeometry(vFinShape, { depth: 0.03, bevelEnabled: false })
  vFinGeo.rotateY(Math.PI / 2)
  const vFin = new THREE.Mesh(vFinGeo, material)
  vFin.position.set(-0.015, 0.04, -0.78)

  group.add(fuselage, nose, tailCone, wings, hTail, vFin)

  return {
    group,
    dispose: () => {
      fuselageGeo.dispose()
      noseGeo.dispose()
      tailConeGeo.dispose()
      wingGeo.dispose()
      hTailGeo.dispose()
      vFinGeo.dispose()
      material.dispose()
    },
  }
}

/**
 * Places an Object3D at progress `t` along a CubicBezierCurve3, oriented along travel direction.
 */
export function placeAirplaneOnCurve(obj, curve, t, scratch) {
  const { pos, tangent, up, right, orthoUp, rotMatrix } = scratch
  curve.getPoint(t, pos)
  curve.getTangent(Math.max(0.002, Math.min(0.998, t)), tangent).normalize()
  up.copy(pos).normalize()
  right.crossVectors(up, tangent)
  if (right.lengthSq() < 1e-6) {
    right.set(1, 0, 0)
  } else {
    right.normalize()
  }
  orthoUp.crossVectors(tangent, right).normalize()
  rotMatrix.makeBasis(right, orthoUp, tangent)
  obj.position.copy(pos)
  obj.quaternion.setFromRotationMatrix(rotMatrix)
}
