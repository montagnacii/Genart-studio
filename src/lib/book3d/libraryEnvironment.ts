import * as THREE from 'three'

/** A warm library captured with tone mapping off, so the window stays brighter than the walls. */
export function createLibraryEnvironment() {
  const scene = new THREE.Scene()
  const owned: Array<THREE.BufferGeometry | THREE.Material> = []

  const keep = <T extends THREE.BufferGeometry | THREE.Material>(resource: T) => {
    owned.push(resource)
    return resource
  }

  const room = new THREE.Mesh(
    keep(new THREE.BoxGeometry()),
    keep(new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(0.22, 0.13, 0.07), side: THREE.BackSide })),
  )
  room.scale.set(14, 9, 14)
  scene.add(room)

  const windowLight = new THREE.Mesh(
    keep(new THREE.PlaneGeometry(4.2, 2.6)),
    keep(new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(8.5, 5.4, 2.4) })),
  )
  windowLight.position.set(1.4, 2.4, -6.4)
  scene.add(windowLight)

  const sky = new THREE.Mesh(
    keep(new THREE.PlaneGeometry(10, 4)),
    keep(new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(1.8, 1.35, 0.85) })),
  )
  sky.position.set(0, 4.2, 0)
  sky.rotation.x = Math.PI / 2
  scene.add(sky)

  const lamp = new THREE.Mesh(
    keep(new THREE.SphereGeometry(0.42, 20, 12)),
    keep(new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(7.2, 2.6, 0.7) })),
  )
  lamp.position.set(-3.4, 1.1, 2.2)
  scene.add(lamp)

  const bounce = new THREE.Mesh(
    keep(new THREE.PlaneGeometry(6, 3.5)),
    keep(new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(0.85, 0.68, 0.46) })),
  )
  bounce.position.set(0, -0.4, 6.2)
  bounce.rotation.y = Math.PI
  scene.add(bounce)

  const key = new THREE.PointLight(0xffc48a, 90, 40, 2)
  key.position.set(1.4, 2.6, -4.8)
  scene.add(key)
  const fill = new THREE.PointLight(0xffe7c7, 16, 30, 2)
  fill.position.set(-2.5, 1.2, 4)
  scene.add(fill)

  return {
    scene,
    dispose() {
      for (const resource of owned) {
        resource.dispose()
      }
    },
  }
}
