import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { BUILTIN_MATCAP_ID, isKnownMatcap } from './look/matcapLibrary'
import type { CutawayAnchor } from './cutawayAnchor'

export type CutawayMode = 'slice' | 'hide-front' | 'hide-sight'

/** 'pivot' = moving the orbit pivot with the pivot gizmo */
export type NavAction = 'orbit' | 'pan' | 'zoom' | 'pivot'

/**
 * How the core entity renderer draws loaded meshes.
 * Lives in core because components/EntityRenderer reads it; extensions may expose controls for it.
 */
export interface RenderState {
  // Geometry inspection & diagnostics
  wireframeMode: boolean
  pointsMode: boolean
  /** Hide meshes that have no matching entity in the hierarchy */
  filterUnmapped: boolean
  /** Force unmapped meshes visible as a neon wireframe */
  highlightUnmapped: boolean

  /** Which faces of meshes render: 'front' culls inner walls, 'double' renders both */
  meshSide: 'front' | 'double'

  // View cutaway (active while something is selected or previewed)
  /** Master switch for the cutaway */
  cutawayEnabled: boolean
  /** Where the plane sits: through the selected object, or through the orbit pivot */
  cutawayAnchor: CutawayAnchor
  /** Keep the plane on with nothing selected (it then sits at the orbit pivot) */
  cutawayAlwaysOn: boolean
  /** How blocking meshes are cleared on selection: slice on plane, hide whole meshes in front, or hide along line of sight */
  cutawayMode: CutawayMode
  /** In 'hide-sight' mode: test actual mesh triangles via BVH (exact) vs bounding sphere only (fastest) */
  cutawaySightExact: boolean
  /** Draw translucent x-ray ghost shells for cut-away / isolated meshes; off skips all ghost draw calls */
  cutawayGhostEnabled: boolean
  /** Opacity of the x-ray ghost (0..1) */
  cutawayGhostOpacity: number
  /** Color of the x-ray ghost (hex) */
  cutawayGhostColor: string
  /**
   * Selection ghost fade. Zoom = camera-to-selection distance / the distance that frames the selection.
   * Ghosts are fully visible at or beyond `cutawayGhostFullAt` and gone at or below `cutawayGhostGoneAt`
   * (equal values = a hard switch).
   */
  cutawayGhostFullAt: number
  cutawayGhostGoneAt: number

  // --- Look (see components/look). Material effects cost no extra draw calls; post effects do. ---
  /** Id of a local matcap in look/matcapLibrary.ts (lighting look of every surface) */
  matcapId: number
  /** MatCap lighting rotation in degrees (0..360) */
  matcapAngle: number
  /** Overall surface brightness multiplier (0.5..2.0) */
  lookBrightness: number
  /** Lift dark shadows toward unshaded tissue color (0..1) */
  lookShadowLift: number
  /** Rim shading strength at grazing angles, 0 = off */
  rimStrength: number
  /** Rim falloff exponent: higher keeps the rim closer to the outline */
  rimPower: number
  /** 'ink' darkens toward the outline, 'glow' lightens */
  rimMode: 'ink' | 'glow'
  /** Focus + context: while something is selected, how much everything else loses color (0..1) */
  contextDesaturate: number
  /** Focus + context: while something is selected, how much everything else fades into the background (0..1) */
  contextFade: number
  /** Depth cue: how much surfaces behind the pivot fade into the background (0 = off) */
  depthFade: number
  /** Where the depth fade starts, as a multiple of the camera-to-pivot distance behind the pivot */
  depthFadeStart: number
  /** Over how much depth the fade ramps to full, as a multiple of the camera-to-pivot distance */
  depthFadeLength: number
  /** How highlighted (selected / hovered) entities are filled */
  highlightFill: 'solid' | 'tint' | 'none'
  /** Tint strength for highlightFill 'tint' (0..1) */
  highlightTint: number

  /** Inverted-hull outside outline on highlighted meshes (no post-processing) */
  hullOutlineEnabled: boolean
  /** Also draw outside outline on the hovered mesh */
  hullOutlineOnHover: boolean
  /** Outside outline thickness in CSS pixels */
  hullOutlineThickness: number

  /** Post: screen-space ambient occlusion (N8AO) */
  aoEnabled: boolean
  /** AO sampling radius in meters (scene units) */
  aoRadius: number
  aoIntensity: number
  /** Compute AO at half resolution (about 4x cheaper) */
  aoHalfRes: boolean
  /** MSAA samples while a post effect is active (the post chain replaces the canvas' own anti-aliasing) */
  postMultisampling: 0 | 2 | 4 | 8

  /** Summary of the last mesh audit (not persisted) */
  lastAudit: string | null

  // 3D Viewport Navigation UI State
  showNavCluster: boolean
  /** Navigation happening right now (canvas, keyboard or nav controls); lights up the matching nav button */
  activeNavAction: NavAction | null
  /** True while CameraControls is actively moving or damping to rest (not persisted; read imperatively) */
  cameraMoving: boolean
  resetViewTrigger: number

  setWireframeMode: (val: boolean) => void
  setLastAudit: (summary: string | null) => void
  setPointsMode: (val: boolean) => void
  setFilterUnmapped: (val: boolean) => void
  setHighlightUnmapped: (val: boolean) => void
  setMeshSide: (val: 'front' | 'double') => void
  setCutawayEnabled: (val: boolean) => void
  setCutawayGhostOpacity: (val: number) => void
  setCutawayGhostColor: (val: string) => void
  setCutawayGhostFullAt: (val: number) => void
  setCutawayGhostGoneAt: (val: number) => void
  setShowNavCluster: (show: boolean) => void
  setActiveNavAction: (action: NavAction | null) => void
  setCameraMoving: (moving: boolean) => void
  triggerResetView: () => void
}

/** Values that changed in v6; forced onto existing users once (see migrate). Keep in sync with the initial state below */
const V6_DEFAULTS: Partial<RenderState> = {
  cutawayAlwaysOn: true,
  cutawayMode: 'hide-sight',
  cutawayGhostEnabled: false,
  matcapAngle: 265,
  lookBrightness: 1.35,
  lookShadowLift: 0.15,
  rimStrength: 0.15,
  rimPower: 4.75,
  rimMode: 'glow',
  contextFade: 0.6,
  depthFade: 0.45,
  depthFadeStart: 0.75,
  highlightTint: 0.25,
  aoRadius: 0.046
}

export const useRenderStore = create<RenderState>()(
  persist(
    (set) => ({
      wireframeMode: false,
      pointsMode: false,
      filterUnmapped: false, // Default false so all meshes are visible by default
      highlightUnmapped: false,

      meshSide: 'double',

      cutawayEnabled: true,
      cutawayAnchor: 'selection',
      cutawayAlwaysOn: true,
      cutawayMode: 'hide-sight',
      cutawaySightExact: true,
      cutawayGhostEnabled: false,
      cutawayGhostOpacity: 0.15,
      cutawayGhostColor: '#B8C4CC',
      cutawayGhostFullAt: 2.0,
      cutawayGhostGoneAt: 1.0,

      matcapId: BUILTIN_MATCAP_ID,
      matcapAngle: 265,
      lookBrightness: 1.35,
      lookShadowLift: 0.15,
      rimStrength: 0.15,
      rimPower: 4.75,
      rimMode: 'glow',
      contextDesaturate: 0,
      contextFade: 0.6,
      depthFade: 0.45,
      depthFadeStart: 0.75,
      depthFadeLength: 1,
      highlightFill: 'none',
      highlightTint: 0.25,

      hullOutlineEnabled: true,
      hullOutlineOnHover: true,
      hullOutlineThickness: 3.5,

      aoEnabled: false,
      aoRadius: 0.046,
      aoIntensity: 2,
      aoHalfRes: true,
      postMultisampling: 4,

      lastAudit: null,
      showNavCluster: true,
      activeNavAction: null,
      cameraMoving: false,
      resetViewTrigger: 0,

      setWireframeMode: (wireframeMode) => set({ wireframeMode }),
      setLastAudit: (lastAudit) => set({ lastAudit }),
      setPointsMode: (pointsMode) => set({ pointsMode }),
      setFilterUnmapped: (filterUnmapped) => set({ filterUnmapped }),
      setHighlightUnmapped: (highlightUnmapped) => set({ highlightUnmapped }),
      setMeshSide: (meshSide) => set({ meshSide }),
      setCutawayEnabled: (cutawayEnabled) => set({ cutawayEnabled }),
      setCutawayGhostOpacity: (cutawayGhostOpacity) => set({ cutawayGhostOpacity }),
      setCutawayGhostColor: (cutawayGhostColor) => set({ cutawayGhostColor }),
      setCutawayGhostFullAt: (cutawayGhostFullAt) => set({ cutawayGhostFullAt }),
      setCutawayGhostGoneAt: (cutawayGhostGoneAt) => set({ cutawayGhostGoneAt }),
      setShowNavCluster: (showNavCluster) => set({ showNavCluster }),
      setActiveNavAction: (activeNavAction) => set({ activeNavAction }),
      setCameraMoving: (cameraMoving) => set((state) => (state.cameraMoving === cameraMoving ? state : { cameraMoving })),
      triggerResetView: () => set((state) => ({ resetViewTrigger: state.resetViewTrigger + 1 }))
    }),
    {
      name: '3dns:render',
      // v1: inner walls (both faces) became the default; v2: Studio Contrast (#79) replaced #64 as default matcap;
      // v4: matcaps are local only (3DNS Studio + Blender greys); online library ids reset to the built-in one
      // v5: contour lines removed; highlight = own color + outside outline (3.5 px) by default
      // v6: new look + cutaway defaults (V6_DEFAULTS)
      // v7: exact BVH line-of-sight cutaway forced on by default
      version: 7,
      migrate: (persisted, version) => {
        const state = (persisted ?? {}) as Partial<RenderState>
        if (version < 1) state.meshSide = 'double'
        if (version < 2 && (state.matcapId === undefined || state.matcapId === 64)) state.matcapId = 79
        if (version < 4) {
          if (state.matcapId === undefined || !isKnownMatcap(state.matcapId)) state.matcapId = BUILTIN_MATCAP_ID
          delete (state as Record<string, unknown>).curatedMatcapIds
        }
        if (version < 5) {
          state.highlightFill = 'none'
          state.hullOutlineEnabled = true
          state.hullOutlineThickness = 3.5
          const legacy = state as Record<string, unknown>
          for (const key of ['contoursEnabled', 'contoursOnHover', 'contourSilhouette', 'contourCreases', 'contourThickness', 'contourDepthThreshold', 'contourCreaseAngle', 'contourHidden']) {
            delete legacy[key]
          }
        }
        if (version < 6) Object.assign(state, V6_DEFAULTS)
        if (version < 7) state.cutawaySightExact = true
        return state as RenderState
      },
      // Diagnostic overlays (wireframe, points, phantom highlight) reset on reload so a debug view never sticks
      partialize: (state) => ({
        filterUnmapped: state.filterUnmapped,
        meshSide: state.meshSide,
        cutawayEnabled: state.cutawayEnabled,
        cutawayAnchor: state.cutawayAnchor,
        cutawayAlwaysOn: state.cutawayAlwaysOn,
        cutawayMode: state.cutawayMode,
        cutawaySightExact: state.cutawaySightExact,
        cutawayGhostEnabled: state.cutawayGhostEnabled,
        cutawayGhostOpacity: state.cutawayGhostOpacity,
        cutawayGhostColor: state.cutawayGhostColor,
        cutawayGhostFullAt: state.cutawayGhostFullAt,
        cutawayGhostGoneAt: state.cutawayGhostGoneAt,
        matcapId: state.matcapId,
        matcapAngle: state.matcapAngle,
        lookBrightness: state.lookBrightness,
        lookShadowLift: state.lookShadowLift,
        rimStrength: state.rimStrength,
        rimPower: state.rimPower,
        rimMode: state.rimMode,
        contextDesaturate: state.contextDesaturate,
        contextFade: state.contextFade,
        depthFade: state.depthFade,
        depthFadeStart: state.depthFadeStart,
        depthFadeLength: state.depthFadeLength,
        highlightFill: state.highlightFill,
        highlightTint: state.highlightTint,
        hullOutlineEnabled: state.hullOutlineEnabled,
        hullOutlineOnHover: state.hullOutlineOnHover,
        hullOutlineThickness: state.hullOutlineThickness,
        aoEnabled: state.aoEnabled,
        aoRadius: state.aoRadius,
        aoIntensity: state.aoIntensity,
        aoHalfRes: state.aoHalfRes,
        postMultisampling: state.postMultisampling,
        showNavCluster: state.showNavCluster
      })
    }
  )
)
