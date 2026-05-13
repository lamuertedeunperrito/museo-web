import * as THREE from 'three'

const ACCEPTED_MEDIA = '.jpg,.jpeg,.png,.webp,.gif,.mp4,image/jpeg,image/png,image/webp,image/gif,video/mp4'
const MAX_VIDEO_BYTES = 25 * 1024 * 1024

export class CanvasUploader {
  constructor(canvasSlots, renderer, quality, artworkStore, onStatus = () => {}) {
    this.canvasSlots = canvasSlots
    this.renderer = renderer
    this.quality = quality
    this.artworkStore = artworkStore
    this.onStatus = onStatus
    this.input = this.createFileInput()
    this.activeSlot = null
  }

  openFileDialog(slot) {
    this.activeSlot = slot
    this.input.value = ''
    this.input.click()
  }

  update() {
    // TODO: pause distant videos when several video slots are active to reduce mobile battery/GPU use.
  }

  createFileInput() {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = ACCEPTED_MEDIA
    input.hidden = true
    input.addEventListener('change', this.onFileSelected)
    document.body.append(input)
    return input
  }

  onFileSelected = () => {
    const file = this.input.files?.[0]
    if (!file || !this.activeSlot) return

    const slot = this.activeSlot
    const mediaType = detectMediaType(file)

    if (!mediaType) {
      this.onStatus('Formato no soportado. Usa JPG, PNG, WEBP, GIF o MP4.')
      return
    }

    if (mediaType === 'video' && file.size > MAX_VIDEO_BYTES) {
      this.onStatus('El video pesa demasiado. Maximo 25 MB.')
      return
    }

    const loader = mediaType === 'video' ? this.loadVideoMedia(file) : this.loadImageMedia(file)

    loader
      .then(async (media) => {
        this.applyMediaToSlot(slot, media)
        await this.artworkStore.put(slot.userData.slotId, {
          type: mediaType,
          name: file.name,
          mimeType: file.type,
          blob: media.blob,
        })
      })
      .catch((error) => {
        console.error('Could not load media slot file', error)
        this.onStatus(mediaType === 'video' ? 'No se pudo reproducir el video.' : 'No se pudo leer la imagen.')
      })
  }

  async restoreSavedArtworks() {
    await Promise.all(
      this.canvasSlots.map(async (slot) => {
        const record = await this.artworkStore.get(slot.userData.slotId)
        if (!record?.blob) return

        const type = record.type ?? 'image'
        const media =
          type === 'video'
            ? await this.createVideoMediaFromBlob(record.blob)
            : await this.createImageMediaFromBlob(record.blob)

        this.applyMediaToSlot(slot, media)
      }),
    )
  }

  async clearSavedArtworks() {
    await this.artworkStore.clear()
    this.canvasSlots.forEach((slot) => this.clearSlotMedia(slot))
  }

  async loadImageMedia(file) {
    if (file.type === 'image/gif' || file.name.toLowerCase().endsWith('.gif')) {
      // Animated GIFs often upload as a valid image but WebGL textures may render only the first frame.
      // A full animated GIF path would need frame decoding or a video conversion pipeline later.
      return this.createImageMediaFromBlob(file, { persistOriginal: true })
    }

    const image = await loadImageFromBlob(file)
    const { width, height } = fitWithinMaxSize(
      image.width,
      image.height,
      this.quality.maxImageTextureSize,
    )

    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height

    const context = canvas.getContext('2d')
    if (!context) throw new Error('Canvas 2D is not available in this browser.')

    context.imageSmoothingEnabled = true
    context.imageSmoothingQuality = this.quality.isMobile ? 'medium' : 'high'
    context.drawImage(image, 0, 0, width, height)

    const blob = await canvasToBlob(canvas)
    const texture = createTextureFromCanvas(canvas, this.renderer, this.quality)

    return {
      blob,
      texture,
      aspect: width / height,
      mediaKind: 'image',
    }
  }

  async createImageMediaFromBlob(blob) {
    const image = await loadImageFromBlob(blob)
    const texture = new THREE.Texture(image)
    configureTexture(texture, this.renderer, this.quality)

    return {
      blob,
      texture,
      aspect: image.width / image.height,
      mediaKind: 'image',
    }
  }

  async loadVideoMedia(file) {
    return this.createVideoMediaFromBlob(file)
  }

  async createVideoMediaFromBlob(blob) {
    const video = document.createElement('video')
    const url = URL.createObjectURL(blob)
    video.src = url
    video.muted = true
    video.loop = true
    video.playsInline = true
    video.autoplay = true
    video.preload = 'metadata'
    video.crossOrigin = 'anonymous'

    await waitForVideoMetadata(video)

    try {
      await video.play()
    } catch (error) {
      console.warn('Video autoplay failed; will retry after user interaction.', error)
      this.onStatus('Toca el lienzo otra vez si el video no inicia.')
    }

    const texture = new THREE.VideoTexture(video)
    configureTexture(texture, this.renderer, this.quality)

    return {
      blob,
      texture,
      video,
      objectUrl: url,
      aspect: video.videoWidth / video.videoHeight,
      mediaKind: 'video',
    }
  }

  applyMediaToSlot(slot, media) {
    if (!Number.isFinite(media.aspect) || media.aspect <= 0) {
      throw new Error('Invalid media aspect ratio.')
    }

    const imagePlane = slot.userData.imagePlane
    const imageBorder = slot.userData.imageBorder
    if (!imagePlane || !imageBorder) return

    this.clearSlotMedia(slot)

    const { width, height } = fitInsideFrame(
      media.aspect,
      slot.userData.artMaxWidth,
      slot.userData.artMaxHeight,
    )

    imagePlane.scale.set(width, height, 1)
    imagePlane.material.map = media.texture
    imagePlane.material.color.set(0xffffff)
    imagePlane.material.toneMapped = false
    imagePlane.material.needsUpdate = true
    imagePlane.visible = true

    this.setEmptySurfaceVisible(slot, false)
    imageBorder.scale.set(slot.userData.artMaxWidth, slot.userData.artMaxHeight, 1)
    imageBorder.visible = true
    slot.userData.media = media
  }

  clearSlotMedia(slot) {
    const imagePlane = slot.userData.imagePlane
    const imageBorder = slot.userData.imageBorder
    const media = slot.userData.media

    if (media?.video) {
      media.video.pause()
      media.video.removeAttribute('src')
      media.video.load()
    }
    if (media?.objectUrl) URL.revokeObjectURL(media.objectUrl)
    if (media?.texture) media.texture.dispose()

    const oldMap = imagePlane?.material.map
    if (oldMap && oldMap !== media?.texture) oldMap.dispose()

    if (imagePlane) {
      imagePlane.material.map = null
      imagePlane.material.needsUpdate = true
      imagePlane.visible = false
    }
    if (imageBorder) imageBorder.visible = false
    this.setEmptySurfaceVisible(slot, true)

    slot.userData.media = null
  }

  setEmptySurfaceVisible(slot, visible) {
    const surface = slot.userData.emptySurface ?? slot.userData.matBoard ?? slot
    if (!surface?.material) return

    surface.material.transparent = !visible
    surface.material.opacity = visible ? 1 : 0
    surface.material.depthWrite = visible
    surface.material.needsUpdate = true
  }
}

function detectMediaType(file) {
  const name = file.name.toLowerCase()
  if (/\.(jpg|jpeg|png|webp|gif)$/.test(name)) return 'image'
  if (/\.mp4$/.test(name)) return 'video'
  if (file.type.startsWith('image/')) return 'image'
  if (file.type === 'video/mp4') return 'video'
  return null
}

function fitInsideFrame(imageAspect, maxWidth, maxHeight) {
  const frameAspect = maxWidth / maxHeight

  if (imageAspect >= frameAspect) {
    return {
      width: maxWidth,
      height: maxWidth / imageAspect,
    }
  }

  return {
    width: maxHeight * imageAspect,
    height: maxHeight,
  }
}

function fitWithinMaxSize(width, height, maxSize) {
  const scale = Math.min(1, maxSize / Math.max(width, height))

  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  }
}

function canvasToBlob(canvas) {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) {
          resolve(blob)
          return
        }

        reject(new Error('The resized image could not be encoded.'))
      },
      'image/jpeg',
      0.9,
    )
  })
}

function configureTexture(texture, renderer, quality) {
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = quality.isMobile ? 1 : renderer.capabilities.getMaxAnisotropy()
  texture.needsUpdate = true
}

function createTextureFromCanvas(canvas, renderer, quality) {
  const texture = new THREE.CanvasTexture(canvas)
  configureTexture(texture, renderer, quality)
  return texture
}

function loadImageFromBlob(blob) {
  return new Promise((resolve, reject) => {
    const image = new Image()
    const imageUrl = URL.createObjectURL(blob)

    image.onload = () => {
      URL.revokeObjectURL(imageUrl)
      resolve(image)
    }
    image.onerror = () => {
      URL.revokeObjectURL(imageUrl)
      reject(new Error('The selected image could not be decoded.'))
    }
    image.src = imageUrl
  })
}

function waitForVideoMetadata(video) {
  return new Promise((resolve, reject) => {
    video.onloadedmetadata = () => resolve()
    video.onerror = () => reject(new Error('The selected video could not be decoded.'))
  })
}
