import * as THREE from 'three'

const WALL_MATERIAL = new THREE.MeshStandardMaterial({ color: 0xe2dacd, roughness: 0.88 })
const ACCENT_WALL_MATERIAL = new THREE.MeshStandardMaterial({ color: 0xcfc6b8, roughness: 0.9 })
const FLOOR_MATERIAL = new THREE.MeshStandardMaterial({ color: 0x6d675f, roughness: 0.52 })
const FLOOR_INLAY_MATERIAL = new THREE.MeshStandardMaterial({ color: 0x4c4944, roughness: 0.58 })
const TRIM_MATERIAL = new THREE.MeshStandardMaterial({ color: 0x202226, roughness: 0.5 })
const WOOD_MATERIAL = new THREE.MeshStandardMaterial({ color: 0x5a4638, roughness: 0.62 })
const MAT_BOARD_MATERIAL = new THREE.MeshStandardMaterial({ color: 0xf2ece2, roughness: 0.74 })
const LABEL_MATERIAL = new THREE.MeshBasicMaterial({ color: 0xefe2ce, transparent: true, opacity: 0.62, toneMapped: false })
const PARTITION_MATERIAL = new THREE.MeshStandardMaterial({ color: 0xd7cbbc, roughness: 0.86 })
const LIGHT_PANEL_MATERIAL = new THREE.MeshBasicMaterial({ color: 0xfff1d1, transparent: true, opacity: 0.78, toneMapped: false })
const PLINTH_SIZE = { width: 1.35, height: 0.95, depth: 1.35 }

export function createMuseumScene(quality) {
  const scene = new THREE.Scene()
  scene.background = new THREE.Color(0x111318)
  scene.fog = new THREE.Fog(0x111318, 20, 44)

  const camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.1, 100)
  const canvasSlots = []
  const plinths = []
  const interactables = []

  addLighting(scene, quality)
  addGallery(scene, quality)
  addCanvasSlots(scene, canvasSlots, interactables, quality)
  addDecor(scene, quality, interactables, plinths)

  return { scene, camera, canvasSlots, plinths, interactables }
}

function addLighting(scene, quality) {
  const ambient = new THREE.HemisphereLight(0xfff2dd, 0x55555c, quality.isMobile ? 2.35 : 2.05)
  scene.add(ambient)

  const main = new THREE.DirectionalLight(0xffedcf, quality.isMobile ? 1.5 : 2.45)
  main.position.set(-4, 7, 6)
  main.castShadow = quality.shadows
  main.shadow.mapSize.set(quality.isMobile ? 512 : 2048, quality.isMobile ? 512 : 2048)
  main.shadow.camera.left = -14
  main.shadow.camera.right = 18
  main.shadow.camera.top = 16
  main.shadow.camera.bottom = -16
  scene.add(main)

  const ceilingLights = [
    [0, 3.35, 10],
    [-4, 3.35, -6],
    [4, 3.35, -6],
    [-5.5, 3.35, 3],
    [10, 3.35, 0],
  ]

  ceilingLights.slice(0, quality.ceilingLightLimit).forEach(([x, y, z]) => {
    const light = new THREE.PointLight(0xffdfad, quality.ceilingLightIntensity, 13, 1.7)
    light.position.set(x, y, z)
    scene.add(light)

    const fixture = new THREE.Mesh(
      new THREE.CylinderGeometry(0.16, 0.2, 0.08, 24),
      new THREE.MeshStandardMaterial({ color: 0xf7dba0, emissive: 0x6b4b1d, roughness: 0.35 }),
    )
    fixture.position.copy(light.position)
    scene.add(fixture)
  })
}

function addGallery(scene, quality) {
  addRoom(scene, { centerX: 0, centerZ: 0, width: 18, depth: 24, height: 4, skipRightWall: true, quality })
  addRoom(scene, { centerX: 11, centerZ: 0, width: 10, depth: 14, height: 4, skipLeftWall: true, quality })

  addDoorFrame(scene, { x: 8.96, z: 0, width: 5.8, height: 3.05, rotationY: Math.PI / 2 })
  addEntryThreshold(scene)
  addCentralPartition(scene)
  addFloorInlays(scene)
  addSkylightPanels(scene)
}

function addRoom(scene, { centerX, centerZ, width, depth, height, skipLeftWall, skipRightWall, quality, accentBack }) {
  const floor = createBox(width, 0.18, depth, FLOOR_MATERIAL)
  floor.position.set(centerX, -0.09, centerZ)
  floor.receiveShadow = quality.shadows
  scene.add(floor)

  const ceiling = createBox(width, 0.16, depth, WALL_MATERIAL)
  ceiling.position.set(centerX, height, centerZ)
  scene.add(ceiling)

  const backWall = createBox(width, height, 0.22, accentBack ? ACCENT_WALL_MATERIAL : WALL_MATERIAL)
  backWall.position.set(centerX, height / 2, centerZ - depth / 2)
  scene.add(backWall)

  const frontWall = createBox(width, height, 0.22, WALL_MATERIAL)
  frontWall.position.set(centerX, height / 2, centerZ + depth / 2)
  scene.add(frontWall)

  if (!skipLeftWall) {
    const leftWall = createBox(0.22, height, depth, WALL_MATERIAL)
    leftWall.position.set(centerX - width / 2, height / 2, centerZ)
    scene.add(leftWall)
  }

  if (!skipRightWall) {
    const rightWall = createBox(0.22, height, depth, WALL_MATERIAL)
    rightWall.position.set(centerX + width / 2, height / 2, centerZ)
    scene.add(rightWall)
  }

  addBaseboards(scene, { centerX, centerZ, width, depth, skipLeftWall, skipRightWall })
  addCeilingTrim(scene, { centerX, centerZ, width, depth, skipLeftWall, skipRightWall, height })
}

function addCanvasSlots(scene, canvasSlots, interactables, quality) {
  // Canvas slots are real meshes so the raycaster can select them for image upload.
  const frameWidth = 2.55
  const frameHeight = 1.75
  const artMaxWidth = 2.26
  const artMaxHeight = 1.46

  const slots = [
    { position: [-5.5, 1.9, -11.82], rotationY: 0 },
    { position: [0, 1.9, -11.82], rotationY: 0 },
    { position: [5.5, 1.9, -11.82], rotationY: 0 },
    { position: [-8.82, 1.9, -4], rotationY: Math.PI / 2 },
    { position: [-8.82, 1.9, 4], rotationY: Math.PI / 2 },
    { position: [11, 1.9, 6.82], rotationY: Math.PI },
  ]

  slots.forEach((slot, index) => {
    const slotId = `canvas-${String(index + 1).padStart(2, '0')}`
    const frame = createBox(frameWidth, frameHeight, 0.12, TRIM_MATERIAL)
    frame.position.set(...slot.position)
    frame.rotation.y = slot.rotationY
    frame.castShadow = quality.shadows
    scene.add(frame)

    addInsetFrame(scene, frame, frameWidth, frameHeight)

    const matBoard = new THREE.Mesh(new THREE.PlaneGeometry(artMaxWidth, artMaxHeight), MAT_BOARD_MATERIAL.clone())
    matBoard.position.set(...slot.position)
    matBoard.rotation.y = slot.rotationY
    matBoard.translateZ(0.09)
    matBoard.name = slotId
    matBoard.userData.isCanvasSlot = true
    matBoard.userData.slotId = slotId
    matBoard.userData.interactionType = 'canvas'
    matBoard.userData.artMaxWidth = artMaxWidth
    matBoard.userData.artMaxHeight = artMaxHeight
    matBoard.userData.emptySurface = matBoard
    scene.add(matBoard)

    const imageBorder = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial({ color: 0x111111, transparent: true, opacity: 0.82, toneMapped: false }),
    )
    imageBorder.position.copy(matBoard.position)
    imageBorder.rotation.copy(matBoard.rotation)
    imageBorder.translateZ(0.008)
    imageBorder.visible = false
    scene.add(imageBorder)

    const imagePlane = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }),
    )
    imagePlane.position.copy(matBoard.position)
    imagePlane.rotation.copy(matBoard.rotation)
    imagePlane.translateZ(0.016)
    imagePlane.visible = false
    scene.add(imagePlane)

    matBoard.userData.imageBorder = imageBorder
    matBoard.userData.imagePlane = imagePlane
    addArtworkLabel(scene, matBoard)
    canvasSlots.push(matBoard)
    interactables.push(matBoard)
  })
}

function addDecor(scene, quality, interactables, plinths) {
  const bench = createBox(3.2, 0.34, 0.82, new THREE.MeshStandardMaterial({ color: 0x323234, roughness: 0.6 }))
  bench.position.set(0, 0.46, 1.5)
  bench.castShadow = quality.shadows
  scene.add(bench)

  const benchBase = createBox(2.4, 0.48, 0.42, TRIM_MATERIAL)
  benchBase.position.set(0, 0.15, 1.5)
  benchBase.castShadow = quality.shadows
  scene.add(benchBase)

  for (let i = 0; i < 5; i += 1) {
    const step = createBox(2.9 - i * 0.08, 0.17, 0.52, i % 2 === 0 ? TRIM_MATERIAL : WOOD_MATERIAL)
    step.position.set(5.8 + i * 0.42, 0.085 + i * 0.08, 5.25 - i * 0.36)
    step.castShadow = quality.shadows
    step.receiveShadow = quality.shadows
    scene.add(step)
  }

  const plinthPositions = [
    [11, 0.47, -3.6],
    [13.5, 0.47, 1],
    [8.7, 0.47, 3.6],
  ]

  plinthPositions.forEach((position, index) => {
    const plinthId = `plinth-${String(index + 1).padStart(2, '0')}`
    const plinth = createBox(PLINTH_SIZE.width, PLINTH_SIZE.height, PLINTH_SIZE.depth, new THREE.MeshStandardMaterial({ color: 0xcac0ad, roughness: 0.78 }))
    plinth.position.set(...position)
    plinth.castShadow = quality.shadows
    plinth.name = plinthId
    plinth.userData.plinthId = plinthId
    plinth.userData.interactionType = 'plinth'
    scene.add(plinth)

    const label = createTextSprite('Subir GLB')
    label.position.set(position[0], position[1] + PLINTH_SIZE.height / 2 + 0.08, position[2])
    scene.add(label)
    plinth.userData.label = label

    plinths.push(plinth)
    interactables.push(plinth)
  })
}

function createBox(width, height, depth, material) {
  return new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), material)
}

function addInsetFrame(scene, frame, frameWidth, frameHeight) {
  const barMaterial = WOOD_MATERIAL
  const zOffset = 0.066
  const horizontalWidth = frameWidth - 0.24
  const verticalHeight = frameHeight - 0.24
  const inset = [
    { width: horizontalWidth, height: 0.08, x: 0, y: frameHeight / 2 - 0.12 },
    { width: horizontalWidth, height: 0.08, x: 0, y: -frameHeight / 2 + 0.12 },
    { width: 0.08, height: verticalHeight, x: -frameWidth / 2 + 0.12, y: 0 },
    { width: 0.08, height: verticalHeight, x: frameWidth / 2 - 0.12, y: 0 },
  ]

  inset.forEach(({ width, height, x, y }) => {
    const bar = createBox(width, height, 0.05, barMaterial)
    bar.position.copy(frame.position)
    bar.rotation.copy(frame.rotation)
    bar.translateX(x)
    bar.translateY(y)
    bar.translateZ(zOffset)
    scene.add(bar)
  })
}

function addEntryThreshold(scene) {
  const portalMaterial = new THREE.MeshStandardMaterial({ color: 0x2b2c30, roughness: 0.42 })
  const z = 8.65
  const left = createBox(0.18, 2.35, 0.22, portalMaterial)
  left.position.set(-3.2, 1.18, z)
  scene.add(left)

  const right = createBox(0.18, 2.35, 0.22, portalMaterial)
  right.position.set(3.2, 1.18, z)
  scene.add(right)

  const top = createBox(6.6, 0.16, 0.22, portalMaterial)
  top.position.set(0, 2.38, z)
  scene.add(top)

  const threshold = createBox(6.2, 0.025, 0.34, FLOOR_INLAY_MATERIAL)
  threshold.position.set(0, 0.012, z)
  scene.add(threshold)
}

function addCentralPartition(scene) {
  const partition = createBox(0.18, 2.15, 4.9, PARTITION_MATERIAL)
  partition.position.set(-2.6, 1.075, -0.6)
  partition.rotation.y = -0.42
  scene.add(partition)

  const cap = createBox(0.24, 0.12, 5.05, WOOD_MATERIAL)
  cap.position.copy(partition.position)
  cap.position.y = 2.2
  cap.rotation.copy(partition.rotation)
  scene.add(cap)
}

function addFloorInlays(scene) {
  const strips = [
    { width: 0.12, depth: 17.5, x: -4.8, z: -0.2, rotationY: 0 },
    { width: 0.1, depth: 9.5, x: 4.65, z: -1.9, rotationY: 0.35 },
    { width: 6.8, depth: 0.1, x: 11, z: 0, rotationY: 0 },
  ]

  strips.forEach(({ width, depth, x, z, rotationY }) => {
    const strip = createBox(width, 0.016, depth, FLOOR_INLAY_MATERIAL)
    strip.position.set(x, 0.012, z)
    strip.rotation.y = rotationY
    scene.add(strip)
  })
}

function addSkylightPanels(scene) {
  const panels = [
    { x: -1.9, z: -3.2, width: 2.6, depth: 0.72 },
    { x: 2.1, z: -3.2, width: 2.6, depth: 0.72 },
    { x: 11, z: -1.9, width: 2.2, depth: 0.64 },
  ]

  panels.forEach(({ x, z, width, depth }) => {
    const panel = new THREE.Mesh(new THREE.PlaneGeometry(width, depth), LIGHT_PANEL_MATERIAL.clone())
    panel.position.set(x, 3.92, z)
    panel.rotation.x = -Math.PI / 2
    scene.add(panel)
  })
}

function addBaseboards(scene, { centerX, centerZ, width, depth, skipLeftWall, skipRightWall }) {
  const thickness = 0.08
  const height = 0.18
  const zBack = centerZ - depth / 2 + 0.14
  const zFront = centerZ + depth / 2 - 0.14
  const xLeft = centerX - width / 2 + 0.14
  const xRight = centerX + width / 2 - 0.14

  const boards = [
    [width, height, thickness, centerX, height / 2, zBack],
    [width, height, thickness, centerX, height / 2, zFront],
  ]

  if (!skipLeftWall) boards.push([thickness, height, depth, xLeft, height / 2, centerZ])
  if (!skipRightWall) boards.push([thickness, height, depth, xRight, height / 2, centerZ])

  boards.forEach(([w, h, d, x, y, z]) => {
    const board = createBox(w, h, d, WOOD_MATERIAL)
    board.position.set(x, y, z)
    scene.add(board)
  })
}

function addCeilingTrim(scene, { centerX, centerZ, width, depth, skipLeftWall, skipRightWall, height }) {
  const trimHeight = 0.1
  const y = height - 0.22
  const boards = [
    [width, trimHeight, 0.08, centerX, y, centerZ - depth / 2 + 0.14],
    [width, trimHeight, 0.08, centerX, y, centerZ + depth / 2 - 0.14],
  ]

  if (!skipLeftWall) boards.push([0.08, trimHeight, depth, centerX - width / 2 + 0.14, y, centerZ])
  if (!skipRightWall) boards.push([0.08, trimHeight, depth, centerX + width / 2 - 0.14, y, centerZ])

  boards.forEach(([w, h, d, x, boardY, z]) => {
    const trim = createBox(w, h, d, TRIM_MATERIAL)
    trim.position.set(x, boardY, z)
    scene.add(trim)
  })
}

function addDoorFrame(scene, { x, z, width, height, rotationY }) {
  const top = createBox(width, 0.24, 0.18, TRIM_MATERIAL)
  top.position.set(x, height, z)
  top.rotation.y = rotationY
  scene.add(top)

  const sideOffset = width / 2
  ;[-sideOffset, sideOffset].forEach((offset) => {
    const side = createBox(0.18, height, 0.18, TRIM_MATERIAL)
    side.position.set(x, height / 2, z)
    side.rotation.y = rotationY
    side.translateX(offset)
    scene.add(side)
  })
}

function addArtworkLabel(scene, canvasSlot) {
  const label = new THREE.Mesh(new THREE.PlaneGeometry(0.76, 0.13), LABEL_MATERIAL.clone())
  label.position.copy(canvasSlot.position)
  label.rotation.copy(canvasSlot.rotation)
  label.translateY(-0.9)
  label.translateZ(0.012)
  scene.add(label)

  const text = createTextPlane('Obra sin titulo', 0.68, 0.11)
  text.position.copy(label.position)
  text.rotation.copy(label.rotation)
  text.translateZ(0.01)
  scene.add(text)
}

function createTextPlane(text, width, height) {
  const canvas = document.createElement('canvas')
  canvas.width = 512
  canvas.height = 128
  const context = canvas.getContext('2d')
  context.clearRect(0, 0, canvas.width, canvas.height)
  context.fillStyle = '#2a241f'
  context.font = '500 42px system-ui, sans-serif'
  context.textAlign = 'center'
  context.textBaseline = 'middle'
  context.fillText(text, canvas.width / 2, canvas.height / 2)

  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  return new THREE.Mesh(
    new THREE.PlaneGeometry(width, height),
    new THREE.MeshBasicMaterial({ map: texture, transparent: true, toneMapped: false }),
  )
}

function createTextSprite(text) {
  const canvas = document.createElement('canvas')
  canvas.width = 256
  canvas.height = 96
  const context = canvas.getContext('2d')
  context.fillStyle = 'rgba(17, 19, 24, 0.72)'
  context.strokeStyle = 'rgba(248, 239, 225, 0.34)'
  context.lineWidth = 4
  roundRect(context, 10, 18, 236, 56, 12)
  context.fill()
  context.stroke()
  context.fillStyle = '#f8efe1'
  context.font = '600 24px system-ui, sans-serif'
  context.textAlign = 'center'
  context.textBaseline = 'middle'
  context.fillText(text, 128, 46)

  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  const material = new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false })
  const sprite = new THREE.Sprite(material)
  sprite.scale.set(1.15, 0.43, 1)
  sprite.userData.setText = (nextText) => {
    context.clearRect(0, 0, canvas.width, canvas.height)
    context.fillStyle = 'rgba(17, 19, 24, 0.72)'
    context.strokeStyle = 'rgba(248, 239, 225, 0.34)'
    roundRect(context, 10, 18, 236, 56, 12)
    context.fill()
    context.stroke()
    context.fillStyle = '#f8efe1'
    context.fillText(nextText, 128, 46)
    texture.needsUpdate = true
  }
  return sprite
}

function roundRect(context, x, y, width, height, radius) {
  context.beginPath()
  context.moveTo(x + radius, y)
  context.lineTo(x + width - radius, y)
  context.quadraticCurveTo(x + width, y, x + width, y + radius)
  context.lineTo(x + width, y + height - radius)
  context.quadraticCurveTo(x + width, y + height, x + width - radius, y + height)
  context.lineTo(x + radius, y + height)
  context.quadraticCurveTo(x, y + height, x, y + height - radius)
  context.lineTo(x, y + radius)
  context.quadraticCurveTo(x, y, x + radius, y)
  context.closePath()
}
