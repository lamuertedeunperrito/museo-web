import * as THREE from 'three'
import { createMuseumScene } from './createMuseumScene.js'
import { PlayerControls } from './PlayerControls.js'
import { CanvasUploader } from './CanvasUploader.js'
import { SculptureUploader } from './SculptureUploader.js'
import { ArtworkStore } from './ArtworkStore.js'
import { QUALITY_CONFIG } from './quality.js'

const HELP_STORAGE_KEY = 'museo-vivo-mobile-help-dismissed'
const TAP_MOVE_TOLERANCE = 10

export class MuseumApp {
  constructor(root) {
    this.root = root
    this.clock = new THREE.Clock()
    this.pointer = new THREE.Vector2()
    this.raycaster = new THREE.Raycaster()
    this.touchStart = null
  }

  start() {
    this.root.innerHTML = `
      <main class="museum-shell quality-${QUALITY_CONFIG.mode}">
        <div class="viewport" id="museum-viewport"></div>
        <div class="hud">
          <div class="reticle" aria-hidden="true"></div>
          <div class="panel">
            <strong>Museo Vivo</strong>
            <span id="museum-status">Click para entrar. WASD para caminar. Mira un lienzo y haz click para subir obra.</span>
          </div>
          <section class="mobile-help" id="mobile-help" aria-label="Ayuda de controles">
            <strong>Museo Vivo</strong>
            <p>Usa el joystick izquierdo para moverte. Arrastra sobre la pantalla para mirar. Toca un lienzo para subir imagen, GIF o MP4 corto.</p>
            <button id="mobile-help-close" type="button">Cerrar</button>
          </section>
          <button class="menu-button" id="options-menu-open" type="button">Menú</button>
          <section class="options-menu" id="options-menu" hidden aria-label="Opciones">
            <div class="options-menu-header">
              <strong>Opciones</strong>
              <button id="options-menu-close" type="button" aria-label="Cerrar menú">Cerrar</button>
            </div>
            <section class="menu-help">
              <strong>Ayuda</strong>
              <p>Joystick izquierdo para moverse. Arrastra la pantalla para mirar. Toca lienzos para subir imagen, GIF o MP4 corto. Fullscreen mejora la experiencia.</p>
            </section>
            <button id="mobile-help-open" type="button">Mostrar ayuda inicial</button>
            <button id="clear-local-artworks" type="button">Limpiar museo local</button>
          </section>
          <button class="fullscreen-button" id="fullscreen-toggle" type="button">Pantalla completa</button>
          <div class="mobile-controls" aria-hidden="false">
            <div class="joystick joystick-left" id="mobile-move-joystick" aria-label="Moverse">
              <div class="joystick-stick" id="mobile-move-stick"></div>
            </div>
          </div>
        </div>
      </main>
    `

    this.viewport = this.root.querySelector('#museum-viewport')
    this.status = this.root.querySelector('#museum-status')
    this.clearButton = this.root.querySelector('#clear-local-artworks')
    this.menuButton = this.root.querySelector('#options-menu-open')
    this.menuPanel = this.root.querySelector('#options-menu')
    this.menuCloseButton = this.root.querySelector('#options-menu-close')
    this.helpPanel = this.root.querySelector('#mobile-help')
    this.helpCloseButton = this.root.querySelector('#mobile-help-close')
    this.helpOpenButton = this.root.querySelector('#mobile-help-open')
    this.fullscreenButton = this.root.querySelector('#fullscreen-toggle')
    this.setDefaultStatus()
    this.syncHelpVisibility()
    this.syncFullscreenButton()
    this.renderer = this.createRenderer()
    this.viewport.append(this.renderer.domElement)

    const { scene, camera, canvasSlots, plinths, interactables } = createMuseumScene(QUALITY_CONFIG)
    this.scene = scene
    this.camera = camera
    this.canvasSlots = canvasSlots
    this.plinths = plinths
    this.interactables = interactables

    this.controls = new PlayerControls(camera, this.renderer.domElement, QUALITY_CONFIG, {
      moveJoystick: this.root.querySelector('#mobile-move-joystick'),
      moveStick: this.root.querySelector('#mobile-move-stick'),
    })
    this.artworkStore = new ArtworkStore()
    this.uploader = new CanvasUploader(
      this.canvasSlots,
      this.renderer,
      QUALITY_CONFIG,
      this.artworkStore,
      (message) => this.setStatus(message),
    )
    this.uploader
      .restoreSavedArtworks()
      .catch((error) => console.error('Could not restore saved artworks', error))
    this.sculptureUploader = new SculptureUploader(
      this.plinths,
      QUALITY_CONFIG,
      (message) => this.setStatus(message),
    )

    window.addEventListener('resize', this.onResize)
    this.renderer.domElement.addEventListener('click', this.onCanvasClick)
    this.renderer.domElement.addEventListener('pointerdown', this.onPointerDown)
    this.renderer.domElement.addEventListener('pointerup', this.onPointerUp)
    this.helpCloseButton.addEventListener('click', this.closeMobileHelp)
    this.helpOpenButton.addEventListener('click', this.openMobileHelp)
    this.clearButton.addEventListener('click', this.onClearLocalArtworks)
    this.menuButton.addEventListener('click', this.openOptionsMenu)
    this.menuCloseButton.addEventListener('click', this.closeOptionsMenu)
    this.fullscreenButton.addEventListener('click', this.onToggleFullscreen)
    document.addEventListener('fullscreenchange', this.syncFullscreenButton)

    this.onResize()
    this.animate()
  }

  createRenderer() {
    const renderer = new THREE.WebGLRenderer({ antialias: QUALITY_CONFIG.antialias })
    renderer.setPixelRatio(this.getPixelRatio())
    renderer.setSize(window.innerWidth, window.innerHeight)
    renderer.setClearColor(0x111318)
    renderer.shadowMap.enabled = QUALITY_CONFIG.shadows
    renderer.shadowMap.type = THREE.PCFSoftShadowMap
    renderer.outputColorSpace = THREE.SRGBColorSpace
    renderer.toneMapping = THREE.ACESFilmicToneMapping
    renderer.toneMappingExposure = 1.05
    return renderer
  }

  onResize = () => {
    const { clientWidth, clientHeight } = this.viewport
    this.renderer.setPixelRatio(this.getPixelRatio())
    this.camera.aspect = clientWidth / clientHeight
    this.camera.updateProjectionMatrix()
    this.renderer.setSize(clientWidth, clientHeight)
  }

  getPixelRatio() {
    return Math.min(window.devicePixelRatio || 1, QUALITY_CONFIG.maxPixelRatio)
  }

  onCanvasClick = () => {
    if (QUALITY_CONFIG.isMobile) return

    if (!this.controls.isLocked) {
      this.controls.lock()
      return
    }

    // With pointer lock active, clicks target the center reticle.
    const target = this.getFocusedInteractable()

    if (target?.userData.interactionType === 'canvas') {
      this.controls.unlock()
      this.uploader.openFileDialog(target)
      return
    }

    if (target?.userData.interactionType === 'plinth') {
      this.controls.unlock()
      this.sculptureUploader.openFileDialog(target)
    }
  }

  onPointerDown = (event) => {
    if (!QUALITY_CONFIG.isMobile || event.pointerType !== 'touch') return

    this.touchStart = {
      id: event.pointerId,
      x: event.clientX,
      y: event.clientY,
    }
  }

  onPointerUp = (event) => {
    if (!QUALITY_CONFIG.isMobile || event.pointerType !== 'touch') return
    if (!this.touchStart || this.touchStart.id !== event.pointerId) return

    const moved = Math.hypot(event.clientX - this.touchStart.x, event.clientY - this.touchStart.y)
    this.touchStart = null
    if (moved > TAP_MOVE_TOLERANCE) return

    const target = this.getInteractableAtScreenPoint(event.clientX, event.clientY)
    if (target?.userData.interactionType === 'canvas') this.uploader.openFileDialog(target)
    if (target?.userData.interactionType === 'plinth') this.sculptureUploader.openFileDialog(target)
  }

  getFocusedInteractable() {
    this.raycaster.setFromCamera(this.pointer, this.camera)
    const hits = this.raycaster.intersectObjects(this.interactables, false)
    const closeHit = hits.find((hit) => hit.distance < 8)
    return closeHit?.object ?? null
  }

  getInteractableAtScreenPoint(clientX, clientY) {
    const rect = this.renderer.domElement.getBoundingClientRect()
    this.pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1
    this.pointer.y = -(((clientY - rect.top) / rect.height) * 2 - 1)
    this.raycaster.setFromCamera(this.pointer, this.camera)

    const hits = this.raycaster.intersectObjects(this.interactables, false)
    return hits.find((hit) => hit.distance < 8)?.object ?? null
  }

  getNearestInteractable() {
    const cameraPosition = this.camera.position
    const candidate = this.interactables
      .map((object) => ({
        object,
        distance: object.getWorldPosition(new THREE.Vector3()).distanceTo(cameraPosition),
      }))
      .filter(({ distance }) => distance < 2.6)
      .sort((a, b) => a.distance - b.distance)[0]

    return candidate?.object ?? null
  }

  setStatus(message) {
    this.status.closest('.panel').hidden = false
    this.status.textContent = message
    window.clearTimeout(this.statusTimer)
    this.statusTimer = window.setTimeout(() => this.setDefaultStatus(), 2200)
  }

  setDefaultStatus() {
    this.status.closest('.panel').hidden = QUALITY_CONFIG.isMobile
    this.status.textContent = QUALITY_CONFIG.isMobile
      ? ''
      : 'Click para entrar. WASD para caminar. Mira un lienzo y haz click para subir media.'
  }

  syncHelpVisibility() {
    if (!QUALITY_CONFIG.isMobile) return

    const dismissed = window.localStorage.getItem(HELP_STORAGE_KEY) === 'true'
    this.helpPanel.hidden = dismissed
  }

  closeMobileHelp = () => {
    this.helpPanel.hidden = true
    window.localStorage.setItem(HELP_STORAGE_KEY, 'true')
  }

  openMobileHelp = () => {
    this.helpPanel.hidden = false
    window.localStorage.removeItem(HELP_STORAGE_KEY)
    this.closeOptionsMenu()
  }

  openOptionsMenu = () => {
    this.menuPanel.hidden = false
  }

  closeOptionsMenu = () => {
    this.menuPanel.hidden = true
  }

  onClearLocalArtworks = () => {
    const confirmed = window.confirm('Borrar todas las obras guardadas localmente en este navegador?')
    if (!confirmed) return

    this.uploader
      .clearSavedArtworks()
      .then(() => {
        this.closeOptionsMenu()
        this.setStatus('Museo local limpiado.')
      })
      .catch((error) => {
        console.error('Could not clear local artworks', error)
        this.setStatus('No se pudo limpiar el museo local.')
      })
  }

  syncFullscreenButton = () => {
    if (!document.fullscreenEnabled) {
      this.fullscreenButton.hidden = true
      return
    }

    this.fullscreenButton.hidden = false
    this.fullscreenButton.textContent = document.fullscreenElement
      ? 'Salir pantalla completa'
      : 'Pantalla completa'
  }

  onToggleFullscreen = () => {
    if (!document.fullscreenEnabled) {
      this.setStatus('Pantalla completa no soportada por este navegador.')
      return
    }

    const action = document.fullscreenElement
      ? document.exitFullscreen()
      : this.root.querySelector('.museum-shell').requestFullscreen()

    action.catch((error) => {
      console.error('Fullscreen error', error)
      this.setStatus('No se pudo cambiar pantalla completa.')
    })
  }

  animate = () => {
    requestAnimationFrame(this.animate)
    const delta = this.clock.getDelta()
    this.controls.update(delta)
    this.uploader.update(delta)
    this.sculptureUploader.update(delta)
    this.renderer.render(this.scene, this.camera)
  }
}
