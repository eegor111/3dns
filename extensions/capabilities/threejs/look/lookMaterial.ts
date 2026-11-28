import * as THREE from 'three'
import { useThemeStore } from '@core/store'

/**
 * Material-level "look" effects, injected into the shared matcap materials.
 *
 * Everything here runs inside the existing draw calls: no extra passes, no extra geometry.
 * Every effect is driven by a shared uniform, so toggling or tuning never recompiles a shader;
 * an effect at strength 0 costs a few ALU ops per pixel.
 *
 * Roles:
 *  - 'context': ordinary entities. Rim shading, focus+context desaturate/fade, depth fade.
 *  - 'focus':   highlighted entities (selected / hovered). Rim shading and the highlight tint;
 *               never faded, so the focus stays readable.
 */

/** Layers a mesh joins while highlighted; the contour pass renders only these */
export const HIGHLIGHT_SELECT_LAYER = 11
export const HIGHLIGHT_HOVER_LAYER = 12

/**
 * Highlight colors, shared by the fill materials and the contour lines. They come from theme roles
 * (the same cyan as the selection in every panel), read once when the 3D code loads.
 */
const theme = useThemeStore.getState()
export const HIGHLIGHT_SELECT_COLOR = theme.getColor('accent-selection')
export const HIGHLIGHT_HOVER_COLOR = theme.getColor('entity-hover')
export const HIGHLIGHT_MARKED_COLOR = theme.getColor('entity-marked')

export type LookRole = 'context' | 'focus'

/** One object per uniform, referenced by every patched material: writing .value updates all of them */
export const lookUniforms = {
  uLookMatcapCos: { value: 1 },
  uLookMatcapSin: { value: 0 },
  uLookBrightness: { value: 1 },
  uLookShadowLift: { value: 0 },
  uLookRim: { value: 0 },
  uLookRimPower: { value: 2.5 },
  uLookRimColor: { value: new THREE.Color(0, 0, 0) },
  /** Background color (linear working space); faded surfaces blend toward it */
  uLookBg: { value: new THREE.Color(0, 0, 0) },
  uLookDesat: { value: 0 },
  uLookContextFade: { value: 0 },
  uLookDepthFade: { value: 0 },
  /** View distances (camera-relative) where the depth fade starts and reaches full */
  uLookFadeNear: { value: 0 },
  uLookFadeFar: { value: 1 }
}

const PARS = /* glsl */ `
uniform float uLookMatcapCos;
uniform float uLookMatcapSin;
uniform float uLookBrightness;
uniform float uLookShadowLift;
uniform float uLookRim;
uniform float uLookRimPower;
uniform vec3 uLookRimColor;
uniform vec3 uLookBg;
uniform float uLookDesat;
uniform float uLookContextFade;
uniform float uLookDepthFade;
uniform float uLookFadeNear;
uniform float uLookFadeFar;
#ifdef LOOK_TINT
uniform vec3 uLookTint;
uniform float uLookTintMix;
#endif
`

const MATCAP_UV_ORIG = 'vec2 uv = vec2( dot( x, normal ), dot( y, normal ) ) * 0.495 + 0.5;'
const MATCAP_UV_ROTATED = /* glsl */ `
	vec2 lookMc = vec2( dot( x, normal ), dot( y, normal ) );
	lookMc = vec2( lookMc.x * uLookMatcapCos - lookMc.y * uLookMatcapSin, lookMc.x * uLookMatcapSin + lookMc.y * uLookMatcapCos );
	vec2 uv = lookMc * 0.495 + 0.5;
`

// After vertex colors: the highlight tint replaces or blends the entity's own color
const TINT = /* glsl */ `
#ifdef LOOK_TINT
	diffuseColor.rgb = mix( diffuseColor.rgb, uLookTint, uLookTintMix );
#endif
`

// Before output: shading terms that belong to the surface (linear light)
const SURFACE = /* glsl */ `
	{
		outgoingLight = mix( outgoingLight, diffuseColor.rgb, uLookShadowLift );
		outgoingLight *= uLookBrightness;
		float lookFacing = clamp( dot( normal, viewDir ), 0.0, 1.0 );
		float lookRim = uLookRim * pow( 1.0 - lookFacing, uLookRimPower );
		outgoingLight = mix( outgoingLight, uLookRimColor, clamp( lookRim, 0.0, 1.0 ) );
#ifdef LOOK_CONTEXT
		float lookLum = dot( outgoingLight, vec3( 0.2126, 0.7152, 0.0722 ) );
		outgoingLight = mix( outgoingLight, vec3( lookLum ), uLookDesat );
#endif
	}
`

// After tone mapping: blend toward the background so faded surfaces recede into it
const FADE = /* glsl */ `
#ifdef LOOK_CONTEXT
	{
		float lookDist = length( vViewPosition );
		float lookFade = uLookDepthFade * smoothstep( uLookFadeNear, uLookFadeFar, lookDist );
		lookFade = max( lookFade, uLookContextFade );
		gl_FragColor.rgb = mix( gl_FragColor.rgb, uLookBg, lookFade );
	}
#endif
`

function inject(source: string, chunk: string, code: string, before = false): string {
  const tag = `#include <${chunk}>`
  if (!source.includes(tag)) {
    console.warn(`[look] shader chunk <${chunk}> not found; effect skipped`)
    return source
  }
  return source.replace(tag, before ? `${code}\n${tag}` : `${tag}\n${code}`)
}

/**
 * Patches a MeshMatcapMaterial (once) with the look effects for its role.
 * Safe to call repeatedly; later calls are no-ops.
 */
export function applyLook(material: THREE.Material, role: LookRole): void {
  if (material.userData.lookRole) return
  material.userData.lookRole = role

  const tint = { value: new THREE.Color(1, 1, 1) }
  const tintMix = { value: 0 }
  if (role === 'focus') {
    material.userData.lookTint = tint
    material.userData.lookTintMix = tintMix
  }

  material.defines = { ...(material.defines ?? {}), [role === 'context' ? 'LOOK_CONTEXT' : 'LOOK_TINT']: '' }

  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, lookUniforms)
    if (role === 'focus') {
      shader.uniforms.uLookTint = tint
      shader.uniforms.uLookTintMix = tintMix
    }
    let fs = shader.fragmentShader
    fs = inject(fs, 'common', PARS)
    fs = inject(fs, 'color_fragment', TINT)
    if (fs.includes(MATCAP_UV_ORIG)) {
      fs = fs.replace(MATCAP_UV_ORIG, MATCAP_UV_ROTATED)
    }
    fs = inject(fs, 'opaque_fragment', SURFACE, true)
    fs = inject(fs, 'tonemapping_fragment', FADE)
    shader.fragmentShader = fs
  }
  material.customProgramCacheKey = () => `look-${role}`
  material.needsUpdate = true
}

/** Sets the highlight fill of a 'focus' material: mix 1 = solid color, 0 = the entity's own color */
export function setLookTint(material: THREE.Material, color: THREE.ColorRepresentation, mix: number): void {
  const tint = material.userData.lookTint as { value: THREE.Color } | undefined
  const tintMix = material.userData.lookTintMix as { value: number } | undefined
  if (tint) tint.value.set(color)
  if (tintMix) tintMix.value = mix
}
