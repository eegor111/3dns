import * as THREE from 'three'
import { BlendFunction, Effect, EffectAttribute } from 'postprocessing'
import { HIGHLIGHT_HOVER_LAYER, HIGHLIGHT_SELECT_LAYER } from './lookMaterial'

/**
 * Contour lines on highlighted entities: outer outline, occluding contours (a crest with
 * more of the same surface behind it), and optionally sharp creases.
 *
 * How:
 *  1. Only the highlighted meshes (layers HIGHLIGHT_*) are drawn into a small half-float buffer:
 *     view-space normal in rgb, view distance in a (positive = selected, negative = hovered, 0 = empty).
 *     Cost: one draw per highlighted mesh; nothing when nothing is highlighted.
 *  2. A full-screen pass compares each highlighted pixel with its neighbors:
 *     neighbor empty -> outline; neighbor much farther -> occluding contour; normals disagree -> crease.
 *     Lines are drawn only on the nearer side of a depth jump, i.e. on the crest itself.
 *  3. The line pixel is depth-tested against the scene, so lines behind other geometry
 *     can be hidden, x-rayed (dimmed) or shown.
 */

const BUFFER_VERT = /* glsl */ `
varying vec3 vContourN;
varying float vContourZ;
void main() {
	vec4 mv = modelViewMatrix * vec4( position, 1.0 );
	vContourZ = -mv.z;
	vContourN = normalize( normalMatrix * normal );
	gl_Position = projectionMatrix * mv;
}
`

const BUFFER_FRAG = /* glsl */ `
uniform float uSign;
varying vec3 vContourN;
varying float vContourZ;
void main() {
	vec3 n = normalize( vContourN );
	if ( !gl_FrontFacing ) n = -n;
	gl_FragColor = vec4( n, vContourZ * uSign );
}
`

const EFFECT_FRAG = /* glsl */ `
uniform sampler2D tHighlight;
uniform float uActive;
uniform float uThickness;
uniform float uDepthThreshold;
uniform float uCreaseThreshold;
uniform float uSilhouette;
uniform float uCreases;
uniform float uHiddenAlpha;
uniform vec3 uSelectColor;
uniform vec3 uHoverColor;

float contourEdge( const in vec4 c, const in vec4 n ) {
	float dc = abs( c.a );
	float dn = abs( n.a );
	if ( dn == 0.0 ) return uSilhouette;                  // neighbor outside the highlight: outline
	if ( dc > dn ) return 0.0;                             // only the nearer side draws: line sits on the crest
	if ( sign( c.a ) != sign( n.a ) ) return 1.0;          // selected touches hovered
	if ( dn - dc > uDepthThreshold * dc ) return 1.0;      // depth jump: occluding contour
	if ( uCreases > 0.5 && 1.0 - dot( c.rgb, n.rgb ) > uCreaseThreshold ) return 1.0;
	return 0.0;
}

void mainImage( const in vec4 inputColor, const in vec2 uv, const in float depth, out vec4 outputColor ) {
	outputColor = inputColor;
	if ( uActive < 0.5 ) return;

	vec4 c = texture2D( tHighlight, uv );
	if ( c.a == 0.0 ) return;

	vec2 o = texelSize * uThickness;
	vec2 d = o * 0.7071;
	float e = 0.0;
	e = max( e, contourEdge( c, texture2D( tHighlight, uv + vec2(  o.x, 0.0 ) ) ) );
	e = max( e, contourEdge( c, texture2D( tHighlight, uv + vec2( -o.x, 0.0 ) ) ) );
	e = max( e, contourEdge( c, texture2D( tHighlight, uv + vec2( 0.0,  o.y ) ) ) );
	e = max( e, contourEdge( c, texture2D( tHighlight, uv + vec2( 0.0, -o.y ) ) ) );
	e = max( e, contourEdge( c, texture2D( tHighlight, uv + vec2(  d.x,  d.y ) ) ) );
	e = max( e, contourEdge( c, texture2D( tHighlight, uv + vec2( -d.x,  d.y ) ) ) );
	e = max( e, contourEdge( c, texture2D( tHighlight, uv + vec2(  d.x, -d.y ) ) ) );
	e = max( e, contourEdge( c, texture2D( tHighlight, uv + vec2( -d.x, -d.y ) ) ) );
	if ( e <= 0.0 ) return;

	// Occlusion: the scene in front of the highlighted surface at this pixel?
	float sceneDist = -getViewZ( depth );
	float dist = abs( c.a );
	float hidden = sceneDist < dist * 0.995 ? 1.0 : 0.0;
	float a = e * mix( 1.0, uHiddenAlpha, hidden );

	vec3 color = c.a > 0.0 ? uSelectColor : uHoverColor;
	outputColor = vec4( mix( inputColor.rgb, color, a ), max( inputColor.a, a ) );
}
`

function makeBufferMaterial(sign: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: BUFFER_VERT,
    fragmentShader: BUFFER_FRAG,
    uniforms: { uSign: { value: sign } },
    side: THREE.DoubleSide
  })
}

export interface ContourOptions {
  thickness: number
  /** Relative depth jump, e.g. 0.02 = 2 % of the distance */
  depthThreshold: number
  creaseAngleDeg: number
  silhouette: boolean
  creases: boolean
  /** Opacity of lines behind other geometry: 0 hides, 1 shows fully */
  hiddenAlpha: number
  selectColor: THREE.ColorRepresentation
  hoverColor: THREE.ColorRepresentation
}

export class ContourEffect extends Effect {
  /** Draw lines for the selected / hovered layer (see setTargets) */
  private drawSelect = false
  private drawHover = false

  private readonly target: THREE.WebGLRenderTarget
  private readonly selectMaterial = makeBufferMaterial(1)
  private readonly hoverMaterial = makeBufferMaterial(-1)
  private readonly scene: THREE.Scene
  private readonly camera: THREE.Camera
  private readonly savedClearColor = new THREE.Color()

  constructor(scene: THREE.Scene, camera: THREE.Camera) {
    const target = new THREE.WebGLRenderTarget(1, 1, {
      type: THREE.HalfFloatType,
      minFilter: THREE.NearestFilter,
      magFilter: THREE.NearestFilter,
      depthBuffer: true
    })
    target.texture.name = 'ContourEffect.highlight'

    super('ContourEffect', EFFECT_FRAG, {
      attributes: EffectAttribute.DEPTH,
      blendFunction: BlendFunction.SRC,
      uniforms: new Map<string, THREE.Uniform>([
        ['tHighlight', new THREE.Uniform(target.texture)],
        ['uActive', new THREE.Uniform(0)],
        ['uThickness', new THREE.Uniform(1.5)],
        ['uDepthThreshold', new THREE.Uniform(0.02)],
        ['uCreaseThreshold', new THREE.Uniform(1 - Math.cos(THREE.MathUtils.degToRad(40)))],
        ['uSilhouette', new THREE.Uniform(1)],
        ['uCreases', new THREE.Uniform(0)],
        ['uHiddenAlpha', new THREE.Uniform(0.3)],
        ['uSelectColor', new THREE.Uniform(new THREE.Color())],
        ['uHoverColor', new THREE.Uniform(new THREE.Color())]
      ])
    })

    this.target = target
    this.scene = scene
    this.camera = camera
  }

  /** Which highlight layers to outline; with neither, the effect draws nothing and renders no buffer */
  setTargets(select: boolean, hover: boolean): void {
    this.drawSelect = select
    this.drawHover = hover
  }

  configure(o: ContourOptions): void {
    const u = this.uniforms
    u.get('uThickness')!.value = o.thickness
    u.get('uDepthThreshold')!.value = o.depthThreshold
    u.get('uCreaseThreshold')!.value = 1 - Math.cos(THREE.MathUtils.degToRad(o.creaseAngleDeg))
    u.get('uSilhouette')!.value = o.silhouette ? 1 : 0
    u.get('uCreases')!.value = o.creases ? 1 : 0
    u.get('uHiddenAlpha')!.value = o.hiddenAlpha
    ;(u.get('uSelectColor')!.value as THREE.Color).set(o.selectColor)
    ;(u.get('uHoverColor')!.value as THREE.Color).set(o.hoverColor)
  }

  override update(renderer: THREE.WebGLRenderer): void {
    const active = this.drawSelect || this.drawHover
    this.uniforms.get('uActive')!.value = active ? 1 : 0
    if (!active) return

    const { scene, camera } = this
    const savedTarget = renderer.getRenderTarget()
    const savedAutoClear = renderer.autoClear
    const savedClearAlpha = renderer.getClearAlpha()
    renderer.getClearColor(this.savedClearColor)
    const savedMask = camera.layers.mask
    const savedOverride = scene.overrideMaterial
    const savedBackground = scene.background

    renderer.setRenderTarget(this.target)
    renderer.setClearColor(0x000000, 0)
    renderer.clear(true, true, false)
    renderer.autoClear = false
    scene.background = null

    // Hovered first, selected last: where both overlap, the selection wins the depth test tie
    if (this.drawHover) {
      camera.layers.set(HIGHLIGHT_HOVER_LAYER)
      scene.overrideMaterial = this.hoverMaterial
      renderer.render(scene, camera)
    }
    if (this.drawSelect) {
      camera.layers.set(HIGHLIGHT_SELECT_LAYER)
      scene.overrideMaterial = this.selectMaterial
      renderer.render(scene, camera)
    }

    camera.layers.mask = savedMask
    scene.overrideMaterial = savedOverride
    scene.background = savedBackground
    renderer.autoClear = savedAutoClear
    renderer.setClearColor(this.savedClearColor, savedClearAlpha)
    renderer.setRenderTarget(savedTarget)
  }

  override setSize(width: number, height: number): void {
    this.target.setSize(Math.max(1, width), Math.max(1, height))
  }

  override dispose(): void {
    this.target.dispose()
    this.selectMaterial.dispose()
    this.hoverMaterial.dispose()
    super.dispose()
  }
}
