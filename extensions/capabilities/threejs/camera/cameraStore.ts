import { create } from 'zustand'
import { persist } from 'zustand/middleware'

export interface CameraState {
  showAxes: boolean
  showGrid: boolean
  showGizmo: boolean
  showNavCluster: boolean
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
  activeNavAction: 'orbit' | 'pan' | 'zoom' | null
  resetViewTrigger: number

  setShowAxes: (show: boolean) => void
  setShowGrid: (show: boolean) => void
  setShowGizmo: (show: boolean) => void
  setShowNavCluster: (show: boolean) => void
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
  setActiveNavAction: (action: 'orbit' | 'pan' | 'zoom' | null) => void
  triggerResetView: () => void
}

export const useCameraStore = create<CameraState>()(persist((set) => ({
  showAxes: true,
  showGrid: false,
  showGizmo: true,
  showNavCluster: true,
  showVaporwaveChamber: true, // Vaporwave laser grid floor and ceiling
  showSelectionBounds: true,  // Bounding box, bounding sphere, and centroid
  showTargetReticle: true,    // Camera focal target indicator
  showCutawayHelper: true,    // Active cutaway slice plane and anchor
  allowTilt: true, // Full 3D orbit on right drag (or Shift/Ctrl+Left drag)
  fov: 50,
  cameraPosition: [0, 1.0, 3],
  cameraTarget: [0, 1.0, 0],

  dollyToCursor: true,
  smoothTime: 0.25,
  autoRotate: false,
  autoRotateSpeed: 1.0,
  rotateViewAction: null,
  activeNavAction: null,
  resetViewTrigger: 0,

  setShowAxes: (showAxes) => set({ showAxes }),
  setShowGrid: (showGrid) => set({ showGrid }),
  setShowGizmo: (showGizmo) => set({ showGizmo }),
  setShowNavCluster: (showNavCluster) => set({ showNavCluster }),
  setShowVaporwaveChamber: (showVaporwaveChamber) => set({ showVaporwaveChamber }),
  setShowSelectionBounds: (showSelectionBounds) => set({ showSelectionBounds }),
  setShowTargetReticle: (showTargetReticle) => set({ showTargetReticle }),
  setShowCutawayHelper: (showCutawayHelper) => set({ showCutawayHelper }),
  setAllowTilt: (allowTilt) => set({ allowTilt }),
  setFov: (fov) => set({ fov }),
  setActiveNavAction: (activeNavAction) => set({ activeNavAction }),
  triggerResetView: () => set((state) => ({ resetViewTrigger: state.resetViewTrigger + 1 })),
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
  setRotateViewAction: (rotateViewAction) => set({ rotateViewAction })
}), {
  name: '3dns:camera',
  // Preferences persist; live telemetry and one-shot view commands do not
  partialize: (s) => ({
    showAxes: s.showAxes, showGrid: s.showGrid, showGizmo: s.showGizmo, showNavCluster: s.showNavCluster,
    showVaporwaveChamber: s.showVaporwaveChamber, showSelectionBounds: s.showSelectionBounds,
    showTargetReticle: s.showTargetReticle, showCutawayHelper: s.showCutawayHelper, allowTilt: s.allowTilt, fov: s.fov,
    dollyToCursor: s.dollyToCursor, smoothTime: s.smoothTime,
    autoRotate: s.autoRotate, autoRotateSpeed: s.autoRotateSpeed
  })
}))
