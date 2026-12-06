import { create } from 'zustand'
import { persist } from 'zustand/middleware'

export type MouseDragPreset = 'orbit-pan' | 'pan-orbit'
export type KeyboardLayout = 'wasd-pan' | 'wasd-orbit'
/** How wheel events are read: guessed per event, or pinned to one device */
export type ScrollInput = 'auto' | 'mouse' | 'touchpad'

export interface CameraState {
  showAxes: boolean
  showGrid: boolean
  showGizmo: boolean
  showVaporwaveChamber: boolean
  showSelectionBounds: boolean
  showTargetReticle: boolean
  showCutawayHelper: boolean
  allowTilt: boolean
  fov: number
  cameraPosition: [number, number, number]
  cameraTarget: [number, number, number]

  // Advanced features & controls
  dollyToCursor: boolean
  smoothTime: number
  autoRotate: boolean
  autoRotateSpeed: number
  rotateViewAction: { azimuth: number, polar: number } | null

  // Global navigation controls
  mouseDragPreset: MouseDragPreset
  invertOrbit: boolean
  invertPan: boolean
  invertZoom: boolean

  // Mouse sensitivities
  mouseOrbitSpeed: number
  mousePanSpeed: number
  mouseZoomSpeed: number

  // Touchpad sensitivities
  touchpadScrollSpeed: number
  touchpadPinchSpeed: number
  scrollInput: ScrollInput

  // Keyboard controls
  keyboardEnabled: boolean
  keyboardLayout: KeyboardLayout
  keyboardOrbitSpeed: number
  keyboardPanSpeed: number
  keyboardZoomSpeed: number

  setShowAxes: (show: boolean) => void
  setShowGrid: (show: boolean) => void
  setShowGizmo: (show: boolean) => void
  setShowVaporwaveChamber: (show: boolean) => void
  setShowSelectionBounds: (show: boolean) => void
  setShowTargetReticle: (show: boolean) => void
  setShowCutawayHelper: (show: boolean) => void
  setAllowTilt: (allow: boolean) => void
  setFov: (fov: number) => void
  setCameraTelemetry: (pos: [number, number, number], target: [number, number, number]) => void
  setDollyToCursor: (val: boolean) => void
  setSmoothTime: (val: number) => void
  setAutoRotate: (val: boolean) => void
  setAutoRotateSpeed: (val: number) => void
  setRotateViewAction: (action: { azimuth: number, polar: number } | null) => void
  setMouseDragPreset: (preset: MouseDragPreset) => void
  setInvertOrbit: (invert: boolean) => void
  setInvertPan: (invert: boolean) => void
  setInvertZoom: (invert: boolean) => void
  setMouseOrbitSpeed: (speed: number) => void
  setMousePanSpeed: (speed: number) => void
  setMouseZoomSpeed: (speed: number) => void
  setTouchpadScrollSpeed: (speed: number) => void
  setTouchpadPinchSpeed: (speed: number) => void
  setScrollInput: (input: ScrollInput) => void
  setKeyboardEnabled: (enabled: boolean) => void
  setKeyboardLayout: (layout: KeyboardLayout) => void
  setKeyboardOrbitSpeed: (speed: number) => void
  setKeyboardPanSpeed: (speed: number) => void
  setKeyboardZoomSpeed: (speed: number) => void
}

/**
 * Start / reset view: front of the body, pivot at about heart height.
 * Assumes metres with the feet near y = 0 (Z-Anatomy). Change here only; start, reset and double-click read it.
 */
export const HOME_VIEW = {
  position: [0, 1.3, 3] as [number, number, number],
  target: [0, 1.3, 0] as [number, number, number]
}

/** Values that changed in v1; forced onto existing users once (see migrate). Keep in sync with the initial state below */
const V1_DEFAULTS: Partial<CameraState> = {
  showAxes: false,
  showSelectionBounds: false,
  showCutawayHelper: false,
  fov: 28,
  smoothTime: 0.15,
  touchpadPinchSpeed: 1.7
}

export const useCameraStore = create<CameraState>()(persist((set) => ({
  showAxes: false,
  showGrid: false,
  showGizmo: true,
  showVaporwaveChamber: true, // Vaporwave laser grid floor and ceiling
  showSelectionBounds: false, // Bounding box, bounding sphere, and centroid
  showTargetReticle: true,    // Camera focal target indicator
  showCutawayHelper: false,   // Active cutaway slice plane and anchor
  allowTilt: true, // Full 3D orbit on right drag (or Shift/Ctrl+Left drag)
  fov: 28,
  cameraPosition: HOME_VIEW.position,
  cameraTarget: HOME_VIEW.target,

  dollyToCursor: true,
  smoothTime: 0.15,
  autoRotate: false,
  autoRotateSpeed: 1.0,
  rotateViewAction: null,

  mouseDragPreset: 'orbit-pan',
  invertOrbit: false,
  invertPan: false,
  invertZoom: false,

  mouseOrbitSpeed: 1.0,
  mousePanSpeed: 1.0,
  mouseZoomSpeed: 1.0,

  touchpadScrollSpeed: 1.0,
  touchpadPinchSpeed: 1.7,
  scrollInput: 'auto',

  keyboardEnabled: true,
  keyboardLayout: 'wasd-pan',
  keyboardOrbitSpeed: 1.0,
  keyboardPanSpeed: 1.0,
  keyboardZoomSpeed: 1.0,

  setShowAxes: (showAxes) => set({ showAxes }),
  setShowGrid: (showGrid) => set({ showGrid }),
  setShowGizmo: (showGizmo) => set({ showGizmo }),
  setShowVaporwaveChamber: (showVaporwaveChamber) => set({ showVaporwaveChamber }),
  setShowSelectionBounds: (showSelectionBounds) => set({ showSelectionBounds }),
  setShowTargetReticle: (showTargetReticle) => set({ showTargetReticle }),
  setShowCutawayHelper: (showCutawayHelper) => set({ showCutawayHelper }),
  setAllowTilt: (allowTilt) => set({ allowTilt }),
  setFov: (fov) => set({ fov }),
  setCameraTelemetry: (cameraPosition, cameraTarget) => set((state) => {
    if (
      state.cameraPosition[0] === cameraPosition[0] &&
      state.cameraPosition[1] === cameraPosition[1] &&
      state.cameraPosition[2] === cameraPosition[2] &&
      state.cameraTarget[0] === cameraTarget[0] &&
      state.cameraTarget[1] === cameraTarget[1] &&
      state.cameraTarget[2] === cameraTarget[2]
    ) {
      return state
    }
    return { cameraPosition, cameraTarget }
  }),
  setDollyToCursor: (dollyToCursor) => set({ dollyToCursor }),
  setSmoothTime: (smoothTime) => set({ smoothTime }),
  setAutoRotate: (autoRotate) => set({ autoRotate }),
  setAutoRotateSpeed: (autoRotateSpeed) => set({ autoRotateSpeed }),
  setRotateViewAction: (rotateViewAction) => set({ rotateViewAction }),
  setMouseDragPreset: (mouseDragPreset) => set({ mouseDragPreset }),
  setInvertOrbit: (invertOrbit) => set({ invertOrbit }),
  setInvertPan: (invertPan) => set({ invertPan }),
  setInvertZoom: (invertZoom) => set({ invertZoom }),
  setMouseOrbitSpeed: (mouseOrbitSpeed) => set({ mouseOrbitSpeed }),
  setMousePanSpeed: (mousePanSpeed) => set({ mousePanSpeed }),
  setMouseZoomSpeed: (mouseZoomSpeed) => set({ mouseZoomSpeed }),
  setTouchpadScrollSpeed: (touchpadScrollSpeed) => set({ touchpadScrollSpeed }),
  setTouchpadPinchSpeed: (touchpadPinchSpeed) => set({ touchpadPinchSpeed }),
  setScrollInput: (scrollInput) => set({ scrollInput }),
  setKeyboardEnabled: (keyboardEnabled) => set({ keyboardEnabled }),
  setKeyboardLayout: (keyboardLayout) => set({ keyboardLayout }),
  setKeyboardOrbitSpeed: (keyboardOrbitSpeed) => set({ keyboardOrbitSpeed }),
  setKeyboardPanSpeed: (keyboardPanSpeed) => set({ keyboardPanSpeed }),
  setKeyboardZoomSpeed: (keyboardZoomSpeed) => set({ keyboardZoomSpeed })
}), {
  name: '3dns:camera',
  // v1: new camera defaults (V1_DEFAULTS)
  version: 1,
  migrate: (persisted, version) => {
    const state = (persisted ?? {}) as Partial<CameraState>
    if (version < 1) Object.assign(state, V1_DEFAULTS)
    return state as CameraState
  },
  // Preferences persist; live telemetry and one-shot view commands do not
  partialize: (s) => ({
    showAxes: s.showAxes, showGrid: s.showGrid, showGizmo: s.showGizmo,
    showVaporwaveChamber: s.showVaporwaveChamber, showSelectionBounds: s.showSelectionBounds,
    showTargetReticle: s.showTargetReticle, showCutawayHelper: s.showCutawayHelper, allowTilt: s.allowTilt, fov: s.fov,
    dollyToCursor: s.dollyToCursor, smoothTime: s.smoothTime,
    autoRotate: s.autoRotate, autoRotateSpeed: s.autoRotateSpeed,
    mouseDragPreset: s.mouseDragPreset, invertOrbit: s.invertOrbit, invertPan: s.invertPan, invertZoom: s.invertZoom,
    mouseOrbitSpeed: s.mouseOrbitSpeed, mousePanSpeed: s.mousePanSpeed, mouseZoomSpeed: s.mouseZoomSpeed,
    touchpadScrollSpeed: s.touchpadScrollSpeed, touchpadPinchSpeed: s.touchpadPinchSpeed, scrollInput: s.scrollInput,
    keyboardEnabled: s.keyboardEnabled, keyboardLayout: s.keyboardLayout,
    keyboardOrbitSpeed: s.keyboardOrbitSpeed, keyboardPanSpeed: s.keyboardPanSpeed, keyboardZoomSpeed: s.keyboardZoomSpeed
  })
}))
