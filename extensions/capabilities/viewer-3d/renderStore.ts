import { create } from 'zustand'
import { persist } from 'zustand/middleware'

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
  /** Opacity of the x-ray ghost (0..1) */
  cutawayGhostOpacity: number
  /** Color of the x-ray ghost (hex) */
  cutawayGhostColor: string
  /**
   * Selection ghost fade. Zoom = camera-to-pivot distance / the distance that frames the selection.
   * Ghosts are fully visible at or beyond `cutawayGhostFullAt` and gone at or below `cutawayGhostGoneAt`
   * (equal values = a hard switch).
   */
  cutawayGhostFullAt: number
  cutawayGhostGoneAt: number

  // --- Look (see components/look). Material effects cost no extra draw calls; post effects do. ---
  /** Matcap index in the drei matcap library (lighting look of every surface) */
  matcapId: number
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

  /** Post: contour lines on highlighted entities (outline + occluding contours) */
  contoursEnabled: boolean
  /** Also draw contours on the hovered entity */
  contoursOnHover: boolean
  /** Draw the outer outline */
  contourSilhouette: boolean
  /** Draw sharp creases (normal breaks), not just depth jumps */
  contourCreases: boolean
  /** Line width in device pixels */
  contourThickness: number
  /** Depth jump that counts as a contour, relative to distance (0.02 = 2 %) */
  contourDepthThreshold: number
  /** Normal break that counts as a crease, in degrees */
  contourCreaseAngle: number
  /** Contour lines hidden behind other geometry */
  contourHidden: 'hide' | 'xray' | 'show'
  /** Contour line color */
  contourColor: 'highlight' | 'ink' | 'white'

  /** Post: screen-space ambient occlusion (N8AO) */
  aoEnabled: boolean
  /** AO sampling radius in meters (scene units) */
  aoRadius: number
  aoIntensity: number
  /** Compute AO at half resolution (about 4x cheaper) */
  aoHalfRes: boolean
  /** MSAA samples while a post effect is active (the post chain replaces the canvas' own anti-aliasing) */
  postMultisampling: 0 | 2 | 4 | 8

  // 3D Viewport Navigation UI State
  showNavCluster: boolean
  activeNavAction: 'orbit' | 'pan' | 'zoom' | null
  resetViewTrigger: number

  setWireframeMode: (val: boolean) => void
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
  setActiveNavAction: (action: 'orbit' | 'pan' | 'zoom' | null) => void
  triggerResetView: () => void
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
      cutawayGhostOpacity: 0.15,
      cutawayGhostColor: '#B8C4CC',
      cutawayGhostFullAt: 2.0,
      cutawayGhostGoneAt: 1.0,

      matcapId: 64,
      rimStrength: 0,
      rimPower: 2.5,
      rimMode: 'ink',
      contextDesaturate: 0,
      contextFade: 0,
      depthFade: 0,
      depthFadeStart: 0,
      depthFadeLength: 1,
      highlightFill: 'solid',
      highlightTint: 0.5,

      contoursEnabled: false,
      contoursOnHover: true,
      contourSilhouette: true,
      contourCreases: false,
      contourThickness: 1.5,
      contourDepthThreshold: 0.02,
      contourCreaseAngle: 40,
      contourHidden: 'xray',
      contourColor: 'highlight',

      aoEnabled: false,
      aoRadius: 0.02,
      aoIntensity: 2,
      aoHalfRes: true,
      postMultisampling: 4,

      showNavCluster: true,
      activeNavAction: null,
      resetViewTrigger: 0,

      setWireframeMode: (wireframeMode) => set({ wireframeMode }),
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
      triggerResetView: () => set((state) => ({ resetViewTrigger: state.resetViewTrigger + 1 }))
    }),
    {
      name: '3dns:render',
      // v1: inner walls (both faces) became the default; switch saved settings over once
      version: 1,
      migrate: (persisted, version) => {
        const state = (persisted ?? {}) as Partial<RenderState>
        if (version < 1) state.meshSide = 'double'
        return state as RenderState
      },
      // Diagnostic overlays (wireframe, points, phantom highlight) reset on reload so a debug view never sticks
      partialize: (state) => ({
        filterUnmapped: state.filterUnmapped,
        meshSide: state.meshSide,
        cutawayEnabled: state.cutawayEnabled,
        cutawayGhostOpacity: state.cutawayGhostOpacity,
        cutawayGhostColor: state.cutawayGhostColor,
        cutawayGhostFullAt: state.cutawayGhostFullAt,
        cutawayGhostGoneAt: state.cutawayGhostGoneAt,
        matcapId: state.matcapId,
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
        contoursEnabled: state.contoursEnabled,
        contoursOnHover: state.contoursOnHover,
        contourSilhouette: state.contourSilhouette,
        contourCreases: state.contourCreases,
        contourThickness: state.contourThickness,
        contourDepthThreshold: state.contourDepthThreshold,
        contourCreaseAngle: state.contourCreaseAngle,
        contourHidden: state.contourHidden,
        contourColor: state.contourColor,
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
