import { Highlighter, PenLine, Focus, Sun, Mountain, Layers2, Aperture, RotateCcw } from 'lucide-react'
import type { SettingSpec } from '../../types/settings'
import { bind, read } from '../../store/bind'
import { useRenderStore } from '../../store/renderStore'
import type { RenderState } from '../../store/renderStore'

/**
 * Look playground: every visual aid as a setting on the core render store.
 * Group captions say what each costs:
 *  - Free: shader math inside the existing draw calls, no extra passes
 *  - Post: mounts the post-processing chain (an extra full-screen pass) while on
 */

const pct = (v: number) => `${Math.round(v * 100)}%`

type LookKey = Exclude<keyof RenderState, `set${string}`>

/** Defaults the Reset button restores (mirrors renderStore's initial values) */
const LOOK_DEFAULTS: Partial<Pick<RenderState, LookKey>> = {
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
  postMultisampling: 4
}

export const resetLook = () => useRenderStore.setState(LOOK_DEFAULTS)

const contoursOn = bind(useRenderStore, 'contoursEnabled')
const aoOn = bind(useRenderStore, 'aoEnabled')

export const lookSettings: SettingSpec[] = [
  {
    kind: 'group', id: 'highlight', title: 'Highlight fill', icon: Highlighter, aside: 'Free', children: [
      {
        kind: 'choice', id: 'highlightFill', label: 'Fill',
        description: 'How selected and hovered structures are colored',
        options: [
          { value: 'solid', label: 'Solid', title: 'Flat highlight color (original look)' },
          { value: 'tint', label: 'Tint', title: 'Highlight color over the structure\'s own color' },
          { value: 'none', label: 'None', title: 'Own color; rely on contour lines' }
        ],
        bind: bind(useRenderStore, 'highlightFill')
      },
      {
        kind: 'slider', id: 'highlightTint', label: 'Tint strength', min: 0.05, max: 0.95, step: 0.05, format: pct,
        showIf: read(useRenderStore, s => s.highlightFill === 'tint'),
        bind: bind(useRenderStore, 'highlightTint')
      }
    ]
  },
  {
    kind: 'group', id: 'contours', title: 'Contour lines', icon: PenLine, aside: 'Post', children: [
      { kind: 'toggle', id: 'contoursEnabled', label: 'Contour lines', description: 'Outline and inner crests of the selected structure', bind: contoursOn },
      { kind: 'toggle', id: 'contoursOnHover', label: 'On hover too', showIf: contoursOn, bind: bind(useRenderStore, 'contoursOnHover') },
      { kind: 'toggle', id: 'contourSilhouette', label: 'Outer outline', showIf: contoursOn, bind: bind(useRenderStore, 'contourSilhouette') },
      { kind: 'slider', id: 'contourThickness', label: 'Thickness', min: 1, max: 4, step: 0.5, unit: 'px', showIf: contoursOn, bind: bind(useRenderStore, 'contourThickness') },
      {
        kind: 'slider', id: 'contourDepthThreshold', label: 'Crest sensitivity',
        description: 'Depth jump that counts as a crest, relative to distance. Lower draws more lines',
        min: 0.005, max: 0.2, step: 0.005, format: (v) => `${(v * 100).toFixed(1)}%`, ends: ['More lines', 'Fewer'],
        showIf: contoursOn, bind: bind(useRenderStore, 'contourDepthThreshold')
      },
      { kind: 'toggle', id: 'contourCreases', label: 'Sharp creases', description: 'Also draw where the surface folds sharply without a depth jump', showIf: contoursOn, bind: bind(useRenderStore, 'contourCreases') },
      {
        kind: 'slider', id: 'contourCreaseAngle', label: 'Crease angle', min: 10, max: 90, step: 5, unit: '°',
        showIf: read(useRenderStore, s => s.contoursEnabled && s.contourCreases),
        bind: bind(useRenderStore, 'contourCreaseAngle')
      },
      {
        kind: 'choice', id: 'contourHidden', label: 'Hidden lines',
        options: [
          { value: 'hide', label: 'Hide', title: 'Lines behind other structures are not drawn' },
          { value: 'xray', label: 'X-ray', title: 'Lines behind other structures are dimmed' },
          { value: 'show', label: 'Show', title: 'Lines draw through everything' }
        ],
        showIf: contoursOn, bind: bind(useRenderStore, 'contourHidden')
      },
      {
        kind: 'choice', id: 'contourColor', label: 'Line color',
        options: [
          { value: 'highlight', label: 'Highlight', title: 'Cyan for selected, red for hovered' },
          { value: 'ink', label: 'Ink', title: 'Near-black, illustration style' },
          { value: 'white', label: 'White' }
        ],
        showIf: contoursOn, bind: bind(useRenderStore, 'contourColor')
      }
    ]
  },
  {
    kind: 'group', id: 'context', title: 'Focus + context', icon: Focus, aside: 'Free', children: [
      {
        kind: 'slider', id: 'contextDesaturate', label: 'Desaturate the rest',
        description: 'While something is selected, everything else loses its color',
        min: 0, max: 1, step: 0.05, format: pct, bind: bind(useRenderStore, 'contextDesaturate')
      },
      {
        kind: 'slider', id: 'contextFade', label: 'Fade the rest',
        description: 'While something is selected, everything else blends into the background',
        min: 0, max: 0.95, step: 0.05, format: pct, bind: bind(useRenderStore, 'contextFade')
      }
    ]
  },
  {
    kind: 'group', id: 'shape', title: 'Shape shading', icon: Sun, aside: 'Free', children: [
      {
        kind: 'slider', id: 'rimStrength', label: 'Rim shading',
        description: 'Soft edge toward each outline; separates overlapping structures',
        min: 0, max: 1, step: 0.05, format: pct, bind: bind(useRenderStore, 'rimStrength')
      },
      {
        kind: 'slider', id: 'rimPower', label: 'Rim width', min: 0.5, max: 6, step: 0.25, ends: ['Wide', 'Thin'],
        showIf: read(useRenderStore, s => s.rimStrength > 0), bind: bind(useRenderStore, 'rimPower')
      },
      {
        kind: 'choice', id: 'rimMode', label: 'Rim tone',
        options: [
          { value: 'ink', label: 'Ink', title: 'Darkens toward the outline' },
          { value: 'glow', label: 'Glow', title: 'Lightens toward the outline' }
        ],
        showIf: read(useRenderStore, s => s.rimStrength > 0), bind: bind(useRenderStore, 'rimMode')
      },
      {
        kind: 'slider', id: 'matcapId', label: 'Matcap', description: 'Lighting look of every surface (0–640, downloads one image per pick)',
        min: 0, max: 640, step: 1, format: (v) => `#${v}`, bind: bind(useRenderStore, 'matcapId')
      },
      {
        kind: 'actions', id: 'matcapStep', actions: [
          { id: 'prev', label: '‹ Previous', run: () => useRenderStore.setState(s => ({ matcapId: Math.max(0, s.matcapId - 1) })) },
          { id: 'default', label: 'Default', title: 'Matcap #64', run: () => useRenderStore.setState({ matcapId: 64 }) },
          { id: 'next', label: 'Next ›', run: () => useRenderStore.setState(s => ({ matcapId: Math.min(640, s.matcapId + 1) })) }
        ]
      }
    ]
  },
  {
    kind: 'group', id: 'depth', title: 'Depth cue', icon: Mountain, aside: 'Free', children: [
      {
        kind: 'slider', id: 'depthFade', label: 'Depth fade',
        description: 'Structures behind the orbit pivot fade into the background',
        min: 0, max: 1, step: 0.05, format: pct, bind: bind(useRenderStore, 'depthFade')
      },
      {
        kind: 'slider', id: 'depthFadeStart', label: 'Starts behind pivot', min: 0, max: 2, step: 0.05, unit: '×',
        description: 'Multiple of the camera-to-pivot distance',
        showIf: read(useRenderStore, s => s.depthFade > 0), bind: bind(useRenderStore, 'depthFadeStart')
      },
      {
        kind: 'slider', id: 'depthFadeLength', label: 'Ramp length', min: 0.1, max: 4, step: 0.1, unit: '×',
        showIf: read(useRenderStore, s => s.depthFade > 0), bind: bind(useRenderStore, 'depthFadeLength')
      }
    ]
  },
  {
    kind: 'group', id: 'ao', title: 'Ambient occlusion', icon: Layers2, aside: 'Post · heavier', children: [
      { kind: 'toggle', id: 'aoEnabled', label: 'Ambient occlusion', description: 'Darkens crevices where structures meet', bind: aoOn },
      {
        kind: 'slider', id: 'aoRadius', label: 'Radius', min: 0.002, max: 0.1, step: 0.002, format: (v) => `${(v * 100).toFixed(1)} cm`,
        showIf: aoOn, bind: bind(useRenderStore, 'aoRadius')
      },
      { kind: 'slider', id: 'aoIntensity', label: 'Intensity', min: 0.5, max: 6, step: 0.25, showIf: aoOn, bind: bind(useRenderStore, 'aoIntensity') },
      { kind: 'toggle', id: 'aoHalfRes', label: 'Half resolution', description: 'About 4× cheaper, slightly softer', showIf: aoOn, bind: bind(useRenderStore, 'aoHalfRes') }
    ]
  },
  {
    kind: 'group', id: 'post', title: 'Post chain', icon: Aperture, children: [
      {
        kind: 'choice', id: 'postMultisampling', label: 'Anti-aliasing',
        description: 'Used while contours or AO are on; replaces the canvas\' own anti-aliasing',
        options: [
          { value: 0, label: 'Off' },
          { value: 2, label: '2×' },
          { value: 4, label: '4×' },
          { value: 8, label: '8×' }
        ],
        layout: 'segmented',
        bind: bind(useRenderStore, 'postMultisampling')
      },
      { kind: 'action', id: 'reset', label: 'Reset all look settings', icon: RotateCcw, run: resetLook }
    ]
  }
]
