import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'

const MAX_GLB_SIZE_MB = 25
const MAX_GLB_BYTES = MAX_GLB_SIZE_MB * 1024 * 1024
const SCULPTURE_TARGET_HEIGHT = 1.35
const SCULPTURE_MAX_WIDTH = 1.18
const ENABLE_SCULPTURE_ROTATION = true
const ROTATION_SPEED = 0.35

export class SculptureUploader {
  constructor(plinths, quality, onStatus) {
    this.plinths = plinths
    this.quality = quality
    this.onStatus = onStatus
    this.loader = new GLTFLoader()
    this.rotatingModels = []
    this.activePlinth = null
    this.input = this.createFileInput()
  }

  openFileDialog(plinth) {
    this.activePlinth = plinth
    this.input.value = ''
    this.input.click()
  }

  update(delta) {
    if (!ENABLE_SCULPTURE_ROTATION) return

    this.rotatingModels.forEach((model) => {
      model.rotation.y += ROTATION_SPEED * delta
    })
  }

  createFileInput() {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = '.glb,model/gltf-binary,application/octet-stream'
    input.hidden = true
    input.addEventListener('change', this.onFileSelected)
    document.body.append(input)
    return input
  }

  onFileSelected = () => {
    const file = this.input.files?.[0]
    if (!file || !this.activePlinth) return

    console.log('[GLB] File selected:', file.name, file.type, file.size)
    console.log('[GLB] Selected plinth:', this.activePlinth.userData.plinthId)

    if (!file.name.toLowerCase().endsWith('.glb')) {
      console.warn('[GLB] Invalid extension:', file.name)
      this.onStatus('El archivo no es .glb.')
      return
    }

    if (file.size > MAX_GLB_BYTES) {
      console.warn('[GLB] File too large:', file.size)
      this.onStatus(`El archivo pesa demasiado. Maximo ${MAX_GLB_SIZE_MB} MB.`)
      return
    }

    if (file.type && file.type !== 'model/gltf-binary' && file.type !== 'application/octet-stream') {
      console.warn('[GLB] Unexpected MIME type, continuing anyway:', file.type)
    }

    const plinth = this.activePlinth
    setPlinthLabel(plinth, 'Cargando modelo...', true)
    this.loadGLBFromFile(file, plinth).catch((error) => {
      console.error('[GLB] Final load failure:', error)
      console.error('[GLB] File info:', { name: file.name, type: file.type, size: file.size })
      setPlinthLabel(plinth, 'Error GLB', true)
      this.onStatus('El GLB parece invalido o usa recursos externos. Abre la consola para ver detalles.')
    })
  }

  async loadGLBFromFile(file, plinth) {
    try {
      const gltf = await this.loadWithArrayBuffer(file)
      this.handleLoadedGLTF(gltf, plinth)
      return
    } catch (parseError) {
      console.error('[GLB] loader.parse error:', parseError)
      console.error('[GLB] File info:', { name: file.name, type: file.type, size: file.size })
      console.warn('[GLB] Falling back to URL.createObjectURL + loader.load().')
    }

    const gltf = await this.loadWithObjectUrl(file)
    this.handleLoadedGLTF(gltf, plinth)
  }

  loadWithObjectUrl(file) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file)
      console.log('[GLB] Starting URL load:', url)

      this.loader.load(
        url,
        (gltf) => {
          URL.revokeObjectURL(url)
          resolve(gltf)
        },
        (event) => {
          console.log('[GLB] Loading progress:', event.loaded, event.total)
        },
        (error) => {
          URL.revokeObjectURL(url)
          reject(error)
        },
      )
    })
  }

  async loadWithArrayBuffer(file) {
    console.log('[GLB] Reading file as ArrayBuffer.')
    const arrayBuffer = await file.arrayBuffer()
    console.log('[GLB] ArrayBuffer bytes:', arrayBuffer.byteLength)

    return new Promise((resolve, reject) => {
      this.loader.parse(
        arrayBuffer,
        '',
        (gltf) => resolve(gltf),
        (error) => {
          console.error('[GLB] loader.parse error:', error)
          reject(error)
        },
      )
    })
  }

  handleLoadedGLTF(gltf, plinth) {
    console.log('[GLB] Loaded gltf:', gltf)
    console.log('[GLB] Scene children:', gltf.scene?.children)

    if (!gltf.scene) {
      this.onStatus('No se pudo leer el modelo. Abre la consola para ver detalles.')
      return
    }

    const placed = this.placeModelOnPlinth(plinth, gltf.scene)
    if (placed) this.onStatus('Escultura cargada.')
  }

  placeModelOnPlinth(plinth, model) {
    if (!model) {
      console.warn('[GLB] El GLB no contiene escena.')
      setPlinthLabel(plinth, 'Sin geometria', true)
      this.onStatus('No se pudo leer el modelo.')
      return false
    }

    model.traverse((object) => {
      if (!object.isMesh) return
      object.castShadow = this.quality.shadows
      object.receiveShadow = this.quality.shadows
      object.visible = true
    })

    console.log('[GLB] Normalizing model.')
    model.updateMatrixWorld(true)
    const originalBox = new THREE.Box3().setFromObject(model)
    const originalSize = originalBox.getSize(new THREE.Vector3())
    console.log('[GLB] original size:', originalSize.toArray())

    if (originalBox.isEmpty()) {
      console.warn('[GLB] Empty bounding box before normalization:', originalBox)
      setPlinthLabel(plinth, 'Sin geometria', true)
      this.onStatus('El modelo cargo, pero no contiene geometria visible.')
      return false
    }

    normalizeModel(model)

    const normalizedBox = new THREE.Box3().setFromObject(model)
    const normalizedSize = normalizedBox.getSize(new THREE.Vector3())
    const largestSide = Math.max(normalizedSize.x, normalizedSize.y, normalizedSize.z)
    if (!Number.isFinite(largestSide) || largestSide <= 0) {
      console.warn('[GLB] Invalid bounding box:', normalizedBox, normalizedSize)
      setPlinthLabel(plinth, 'Sin geometria', true)
      this.onStatus('El modelo cargo, pero no contiene geometria visible.')
      return false
    }

    const scale = Math.min(
      ...[
        normalizedSize.y > 0 ? SCULPTURE_TARGET_HEIGHT / normalizedSize.y : null,
        normalizedSize.x > 0 ? SCULPTURE_MAX_WIDTH / normalizedSize.x : null,
        normalizedSize.z > 0 ? SCULPTURE_MAX_WIDTH / normalizedSize.z : null,
      ].filter((value) => Number.isFinite(value) && value > 0),
    )
    console.log('[GLB] scale factor:', scale)
    if (!Number.isFinite(scale) || scale <= 0) {
      console.warn('[GLB] Invalid scale factor:', scale)
      setPlinthLabel(plinth, 'Sin geometria', true)
      this.onStatus('El modelo cargo, pero no contiene geometria visible.')
      return false
    }

    if (scale < 0.02 || scale > 100) {
      console.warn('[GLB] Extreme scale detected:', scale)
      this.onStatus('El modelo cargo, pero puede estar fuera de escala.')
    }

    model.scale.setScalar(scale)
    model.visible = true
    model.updateMatrixWorld(true)

    const plinthBox = new THREE.Box3().setFromObject(plinth)
    const modelBox = new THREE.Box3().setFromObject(model)
    const modelCenter = modelBox.getCenter(new THREE.Vector3())
    const plinthCenter = plinthBox.getCenter(new THREE.Vector3())

    model.position.x += plinthCenter.x - modelCenter.x
    model.position.z += plinthCenter.z - modelCenter.z
    model.position.y += plinthBox.max.y - modelBox.min.y + 0.02
    model.updateMatrixWorld(true)

    const previousModel = plinth.userData.model
    if (previousModel) {
      console.log('[GLB] Eliminando modelo anterior del plinto:', plinth.userData.plinthId)
      plinth.parent.remove(previousModel)
      disposeObject(previousModel)
      this.rotatingModels = this.rotatingModels.filter((item) => item !== previousModel)
    }

    plinth.parent.add(model)
    plinth.userData.model = model
    this.rotatingModels.push(model)
    setPlinthLabel(plinth, 'Subir GLB', false)
    console.log('[GLB] final position:', model.position.toArray())
    console.log('[GLB] added to scene')
    console.log('[GLB] Model placement:', {
      plinthId: plinth.userData.plinthId,
      scale,
      position: model.position.toArray(),
      size: normalizedSize.toArray(),
    })
    return true
  }
}

function normalizeModel(model) {
  const box = new THREE.Box3().setFromObject(model)
  const center = box.getCenter(new THREE.Vector3())
  model.position.sub(center)
}

function disposeObject(object) {
  object.traverse((child) => {
    if (!child.isMesh) return
    child.geometry?.dispose()

    const materials = (Array.isArray(child.material) ? child.material : [child.material]).filter(Boolean)
    materials.forEach((material) => {
      Object.values(material).forEach((value) => {
        if (value?.isTexture) value.dispose()
      })
      material.dispose()
    })
  })
}

function setPlinthLabel(plinth, text, visible) {
  const label = plinth.userData.label
  if (!label) return

  label.userData.setText?.(text)
  label.visible = visible
}
