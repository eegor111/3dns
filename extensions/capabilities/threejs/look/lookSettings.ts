import { Highlighter, Focus, Sun, Mountain, Layers2, RotateCcw, Sparkles } from 'lucide-react'
import type { SettingSpec } from '@core/types'
import { bind, read } from '@core/store'
import { useRenderStore, type RenderState } from '../renderStore'
import { MatcapControl } from './MatcapControl'
import { BUILTIN_MATCAP_ID } from './matcapLibrary'

/**
 * Look playground: every visual aid as a setting on the core render store.
 * Group captions show estimated GPU cost:
 *  - Free: shader math inside the existing draw calls, no extra passes
 *  - Low: extra draw pass on highlighted meshes only (no post-processing)
 *  - Medium / High: mounts the full-screen post-processing chain while on
 */

const pct = (v: number) => `${Math.round(v * 100)}%`

type LookKey = Exclude<keyof RenderState, `set${string}`>

/** Defaults the Reset button restores (mirrors renderStore's initial values) */
const LOOK_DEFAULTS: Partial<Pick<RenderState, LookKey>> = {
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
  postMultisampling: 4
}

export const resetLook = () => useRenderStore.setState(LOOK_DEFAULTS)

const hullOn = bind(useRenderStore, 'hullOutlineEnabled')
const aoOn = bind(useRenderStore, 'aoEnabled')

export const lookSettings: SettingSpec[] = [
  {
    kind: 'group', id: 'highlight', title: 'Highlight fill', icon: Highlighter, aside: 'Free', collapsible: true, children: [
      {
        kind: 'choice', id: 'highlightFill', label: 'Fill',
        description: 'How selected and hovered structures are colored',
        options: [
          { value: 'solid', label: 'Solid', title: 'Flat highlight color (original look)' },
          { value: 'tint', label: 'Tint', title: 'Highlight color over the structure\'s own color' },
          { value: 'none', label: 'None', title: 'Own color; rely on the outside outline' }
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
    kind: 'group', id: 'hullOutline', title: 'Outside outline', icon: Sparkles, aside: 'Low', collapsible: true, children: [
      {
        kind: 'toggle', id: 'hullOutlineEnabled', label: 'Outside outline',
        description: 'Cartoon-style cyan (selected) and red (hovered) outline behind the mesh; no post-processing',
        bind: hullOn
      },
      { kind: 'toggle', id: 'hullOutlineOnHover', label: 'On hover too', showIf: hullOn, bind: bind(useRenderStore, 'hullOutlineOnHover') },
      { kind: 'slider', id: 'hullOutlineThickness', label: 'Thickness', min: 1, max: 6, step: 0.5, unit: 'px', showIf: hullOn, bind: bind(useRenderStore, 'hullOutlineThickness') }
    ]
  },
  {
    kind: 'group', id: 'context', title: 'Focus + context', icon: Focus, aside: 'Free', collapsible: true, children: [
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
    kind: 'group', id: 'shape', title: 'Shape shading', icon: Sun, aside: 'Free', collapsible: true, children: [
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
        kind: 'custom', id: 'matcap', component: MatcapControl
      },
      {
        kind: 'slider', id: 'matcapAngle', label: 'Light direction',
        description: 'Rotate the MatCap lighting around the view',
        min: 0, max: 360, step: 5, unit: '°',
        bind: bind(useRenderStore, 'matcapAngle')
      },
      {
        kind: 'slider', id: 'lookBrightness', label: 'Brightness',
        description: 'Overall surface brightness',
        min: 0.5, max: 2.0, step: 0.05, format: (v) => `${Math.round(v * 100)}%`,
        bind: bind(useRenderStore, 'lookBrightness')
      },
      {
        kind: 'slider', id: 'lookShadowLift', label: 'Lift shadows',
        description: 'Soften dark crevices toward the tissue\'s own color',
        min: 0, max: 0.85, step: 0.05, format: pct,
        bind: bind(useRenderStore, 'lookShadowLift')
      }
    ]
  },
  {
    kind: 'group', id: 'depth', title: 'Depth cue', icon: Mountain, aside: 'Free', collapsible: true, children: [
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
    kind: 'group', id: 'ao', title: 'Ambient occlusion', icon: Layers2, aside: 'High', collapsible: true, children: [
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
    kind: 'action', id: 'reset', label: 'Reset shading', icon: RotateCcw, run: resetLook
  }
]
