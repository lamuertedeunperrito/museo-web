import { PointerLockControls } from 'three/examples/jsm/controls/PointerLockControls.js'

const PLAYER_HEIGHT = 1.65
const MOVE_SPEED = 4.8
const MOBILE_JOYSTICK_DEADZONE = 0.08
const JOYSTICK_RADIUS = 48
const TOUCH_LOOK_SENSITIVITY_X = 0.0032
const TOUCH_LOOK_SENSITIVITY_Y = 0.0022
const TOUCH_MAX_PITCH = Math.PI * 0.42

export class PlayerControls {
  constructor(camera, element, quality, mobileUi = {}) {
    this.camera = camera
    this.element = element
    this.quality = quality
    this.mobileUi = mobileUi
    this.keys = new Set()
    this.moveJoystick = createJoystickState()
    this.lookTouch = null
    this.yaw = 0
    this.pitch = 0
    this.bounds = {
      minX: -8.6,
      maxX: 14.7,
      minZ: -12.2,
      maxZ: 12.2,
    }

    camera.position.set(0, PLAYER_HEIGHT, 7)

    if (quality.isMobile) {
      this.controls = null
      this.camera.rotation.order = 'YXZ'
      this.bindMobileEvents()
    } else {
      this.controls = new PointerLockControls(camera, element)
      this.bindDesktopEvents()
    }
  }

  get isLocked() {
    return this.quality.isMobile || this.controls.isLocked
  }

  lock() {
    if (!this.quality.isMobile) this.controls.lock()
  }

  unlock() {
    if (!this.quality.isMobile) this.controls.unlock()
  }

  update(delta) {
    if (this.quality.isMobile) {
      this.updateMobile(delta)
      return
    }

    this.updateDesktop(delta)
  }

  updateDesktop(delta) {
    if (!this.controls.isLocked) return

    const distance = MOVE_SPEED * delta

    // PointerLockControls handles camera direction; this layer only maps keys to movement.
    if (this.keys.has('KeyW')) this.controls.moveForward(distance)
    if (this.keys.has('KeyS')) this.controls.moveForward(-distance)
    if (this.keys.has('KeyA')) this.controls.moveRight(-distance)
    if (this.keys.has('KeyD')) this.controls.moveRight(distance)

    this.clampCameraPosition()
  }

  updateMobile(delta) {
    const distance = MOVE_SPEED * delta
    const forwardX = -Math.sin(this.yaw)
    const forwardZ = -Math.cos(this.yaw)
    const rightX = Math.cos(this.yaw)
    const rightZ = -Math.sin(this.yaw)

    this.camera.position.x +=
      (forwardX * applyDeadzone(this.moveJoystick.y) + rightX * applyDeadzone(this.moveJoystick.x)) *
      distance
    this.camera.position.z +=
      (forwardZ * applyDeadzone(this.moveJoystick.y) + rightZ * applyDeadzone(this.moveJoystick.x)) *
      distance
    this.camera.rotation.set(this.pitch, this.yaw, 0)
    this.clampCameraPosition()
  }

  clampCameraPosition() {
    this.camera.position.x = clamp(this.camera.position.x, this.bounds.minX, this.bounds.maxX)
    this.camera.position.z = clamp(this.camera.position.z, this.bounds.minZ, this.bounds.maxZ)
    this.camera.position.y = PLAYER_HEIGHT
  }

  bindDesktopEvents() {
    window.addEventListener('keydown', (event) => {
      if (isMovementKey(event.code)) this.keys.add(event.code)
    })

    window.addEventListener('keyup', (event) => {
      if (isMovementKey(event.code)) this.keys.delete(event.code)
    })
  }

  bindMobileEvents() {
    this.bindJoystick(this.mobileUi.moveJoystick, this.mobileUi.moveStick, this.moveJoystick)
    this.element.addEventListener('pointerdown', this.onLookStart)
    this.element.addEventListener('pointermove', this.onLookMove)
    this.element.addEventListener('pointerup', this.onLookEnd)
    this.element.addEventListener('pointercancel', this.onLookEnd)
  }

  bindJoystick(base, stick, state) {
    if (!base || !stick) return

    base.addEventListener('pointerdown', (event) => {
      event.preventDefault()
      event.stopPropagation()
      state.pointerId = event.pointerId
      base.setPointerCapture(event.pointerId)
      updateJoystickFromEvent(event, base, stick, state)
    })

    base.addEventListener('pointermove', (event) => {
      if (event.pointerId !== state.pointerId) return
      event.preventDefault()
      event.stopPropagation()
      updateJoystickFromEvent(event, base, stick, state)
    })

    const endJoystick = (event) => {
      if (event.pointerId !== state.pointerId) return
      event.preventDefault()
      event.stopPropagation()
      state.pointerId = null
      state.x = 0
      state.y = 0
      stick.style.transform = 'translate(-50%, -50%)'
    }

    base.addEventListener('pointerup', endJoystick)
    base.addEventListener('pointercancel', endJoystick)
  }

  onLookStart = (event) => {
    if (event.pointerType !== 'touch') return

    this.lookTouch = {
      id: event.pointerId,
      x: event.clientX,
      y: event.clientY,
    }
    this.element.setPointerCapture(event.pointerId)
  }

  onLookMove = (event) => {
    if (!this.lookTouch || event.pointerId !== this.lookTouch.id) return

    const deltaX = event.clientX - this.lookTouch.x
    const deltaY = event.clientY - this.lookTouch.y
    this.lookTouch.x = event.clientX
    this.lookTouch.y = event.clientY

    this.yaw += deltaX * TOUCH_LOOK_SENSITIVITY_X
    this.pitch = clamp(
      this.pitch + deltaY * TOUCH_LOOK_SENSITIVITY_Y,
      -TOUCH_MAX_PITCH,
      TOUCH_MAX_PITCH,
    )
  }

  onLookEnd = (event) => {
    if (this.lookTouch?.id === event.pointerId) this.lookTouch = null
  }
}

function isMovementKey(code) {
  return code === 'KeyW' || code === 'KeyA' || code === 'KeyS' || code === 'KeyD'
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value))
}

function applyDeadzone(value) {
  const magnitude = Math.abs(value)
  if (magnitude < MOBILE_JOYSTICK_DEADZONE) return 0

  return Math.sign(value) * ((magnitude - MOBILE_JOYSTICK_DEADZONE) / (1 - MOBILE_JOYSTICK_DEADZONE))
}

function createJoystickState() {
  return { x: 0, y: 0, pointerId: null }
}

function updateJoystickFromEvent(event, base, stick, state) {
  const rect = base.getBoundingClientRect()
  const centerX = rect.left + rect.width / 2
  const centerY = rect.top + rect.height / 2
  const deltaX = event.clientX - centerX
  const deltaY = event.clientY - centerY
  const distance = Math.min(JOYSTICK_RADIUS, Math.hypot(deltaX, deltaY))
  const angle = Math.atan2(deltaY, deltaX)
  const stickX = Math.cos(angle) * distance
  const stickY = Math.sin(angle) * distance

  state.x = stickX / JOYSTICK_RADIUS
  state.y = -stickY / JOYSTICK_RADIUS
  stick.style.transform = `translate(calc(-50% + ${stickX}px), calc(-50% + ${stickY}px))`
}
