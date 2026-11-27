import { useEffect, useMemo, useRef } from 'react'
import { useFrame, type ThreeEvent } from '@react-three/fiber'
import * as THREE from 'three'
import { useEntityRegistry, useStore } from '@core/store'
import {
  enigmaNodeBounds,
  enigmaNodeClickTarget,
  enigmaNodeEntityIds,
  useEnigmaStore,
  type EnigmaNode
} from './enigmaStore'
import { buildEnigmaTractCurve } from './enigmaRouter'

const STREAMER_VERTEX_SHADER = `
  attribute float aProgress;
  attribute float aPersistence;
  varying float vProgress;
  varying float vPersistence;

  void main() {
    vProgress = aProgress;
    vPersistence = aPersistence;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`

const STREAMER_FRAGMENT_SHADER = `
  uniform float uTime;
  uniform float uSpeed;
  uniform float uIntensity;
  uniform float uDirection;
  uniform vec3 uAccentColor;
  uniform vec3 uCyanColor;

  varying float vProgress;
  varying float vPersistence;

  void main() {
    float pFactor = clamp(vPersistence / 100.0, 0.0, 1.0);
    vec3 baseColor = mix(uCyanColor, uAccentColor, pFactor);
    float baseAlpha = mix(0.12, 0.42, pFactor);

    float streamerPos = fract(uTime * uSpeed * 0.45);
    float dist = fract(vProgress - streamerPos);
    if (uDirection < -0.5) {
      dist = fract((1.0 - vProgress) - streamerPos);
    } else if (abs(uDirection) < 0.1) {
      dist = min(fract(vProgress - streamerPos), fract((1.0 - vProgress) - streamerPos));
    }

    float comet = exp(-dist * 18.0) * step(0.0, dist);
    vec3 finalColor = mix(baseColor, vec3(1.0, 1.0, 1.0), comet * 0.9);
    float finalAlpha = clamp(baseAlpha + comet * 0.85 * uIntensity, 0.0, 1.0);

    gl_FragColor = vec4(finalColor, finalAlpha);
  }
`

/**
 * 3D scene overlay contributed by the ENIGMA extension.
 * Renders the 82 ENIGMA regions (instanced spheres) and active structural tracts (1 draw call),
 * positioning each region dynamically from registered 3D meshes (falling back to MNI centers).
 */
export function EnigmaScene() {
  const status = useEnigmaStore(s => s.status)
  const nodes = useEnigmaStore(s => s.nodes)
  const edges = useEnigmaStore(s => s.edges)
  const showIn3D = useEnigmaStore(s => s.showIn3D)
  const showTracts = useEnigmaStore(s => s.showTracts)
  const showNodes = useEnigmaStore(s => s.showNodes)
  const curveMode = useEnigmaStore(s => s.curveMode)
  const nodeScale = useEnigmaStore(s => s.nodeScale)
  const streamerDirection = useEnigmaStore(s => s.streamerDirection)
  const streamerSpeed = useEnigmaStore(s => s.streamerSpeed)
  const streamerIntensity = useEnigmaStore(s => s.streamerIntensity)
  const load = useEnigmaStore(s => s.load)

  const entityRevision = useEntityRegistry(s => s.revision)
  const selectedNodeId = useStore(s => s.selectedNodeId)
  const setSelectedNodeId = useStore(s => s.setSelectedNodeId)
  const setTargetBounds = useStore(s => s.setTargetBounds)

  useEffect(() => {
    if (showIn3D) load()
  }, [showIn3D, load])

  const dirScalar = streamerDirection === 'afferent' ? -1.0 : streamerDirection === 'bidirectional' ? 0.0 : 1.0

  // Resolve region centers dynamically from any loaded 3D meshes (falls back to MNI center)
  const resolvedNodes = useMemo(() => {
    void entityRevision
    return nodes.map(node => ({
      node,
      bounds: enigmaNodeBounds(node),
      entityIds: enigmaNodeEntityIds(node)
    }))
  }, [nodes, entityRevision])

  const byId = useMemo(() => {
    const map = new Map<string, (typeof resolvedNodes)[number]>()
    for (const entry of resolvedNodes) map.set(entry.node.id, entry)
    return map
  }, [resolvedNodes])

  // Single-draw-call BufferGeometry for active ENIGMA tracts
  const tractGeometry = useMemo(() => {
    const geom = new THREE.BufferGeometry()
    if (status !== 'ready' || !showIn3D || !showTracts || edges.length === 0) return geom

    const positions: number[] = []
    const progressList: number[] = []
    const persistenceList: number[] = []
    const SAMPLES = 16

    for (const edge of edges) {
      const a = byId.get(edge.source)
      const b = byId.get(edge.target)
      if (!a || !b) continue

      const curve = buildEnigmaTractCurve(
        a.node,
        a.bounds.center,
        b.node,
        b.bounds.center,
        curveMode === 'straight'
      )
      const pts = curve.getPoints(SAMPLES)
      for (let i = 0; i < pts.length - 1; i++) {
        const p1 = pts[i]
        const p2 = pts[i + 1]
        positions.push(p1.x, p1.y, p1.z, p2.x, p2.y, p2.z)
        progressList.push(i / (pts.length - 1), (i + 1) / (pts.length - 1))
        persistenceList.push(edge.persistence ?? 100, edge.persistence ?? 100)
      }
    }

    geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
    geom.setAttribute('aProgress', new THREE.Float32BufferAttribute(progressList, 1))
    geom.setAttribute('aPersistence', new THREE.Float32BufferAttribute(persistenceList, 1))
    return geom
  }, [status, showIn3D, showTracts, edges, byId, curveMode])

  useEffect(() => () => tractGeometry.dispose(), [tractGeometry])

  const shaderMaterial = useMemo(() => new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uSpeed: { value: 1.0 },
      uIntensity: { value: 1.0 },
      uDirection: { value: 1.0 },
      uAccentColor: { value: new THREE.Color('#FFF000') },
      uCyanColor: { value: new THREE.Color('#00FFFF') }
    },
    vertexShader: STREAMER_VERTEX_SHADER,
    fragmentShader: STREAMER_FRAGMENT_SHADER,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending
  }), [])

  const shaderMaterialRef = useRef<THREE.ShaderMaterial>(null)

  useEffect(() => () => shaderMaterial.dispose(), [shaderMaterial])

  useFrame((_, delta) => {
    const mat = shaderMaterialRef.current
    if (!mat || !showIn3D || !showTracts) return
    mat.uniforms.uTime.value += delta
    mat.uniforms.uSpeed.value = streamerSpeed
    mat.uniforms.uIntensity.value = streamerIntensity
    mat.uniforms.uDirection.value = dirScalar
  })

  const instancedNodesRef = useRef<THREE.InstancedMesh>(null)

  useEffect(() => {
    const mesh = instancedNodesRef.current
    if (!mesh || status !== 'ready' || !showIn3D || !showNodes || resolvedNodes.length === 0) return

    const dummy = new THREE.Object3D()
    const colorSelected = new THREE.Color('#00FFFF')
    const colorSubcortical = new THREE.Color('#FFF000')
    const colorCortical = new THREE.Color('#4DEEEA')

    for (let i = 0; i < resolvedNodes.length; i++) {
      const { node, bounds, entityIds } = resolvedNodes[i]
      const isSelected = Boolean(
        selectedNodeId && (selectedNodeId === node.id || entityIds.includes(selectedNodeId))
      )
      const baseRadius = isSelected ? 0.006 : (node.type === 'subcortical' ? 0.004 : 0.003)
      const sphereRadius = Math.max(0.0003, baseRadius * nodeScale)

      dummy.position.set(bounds.center[0], bounds.center[1], bounds.center[2])
      dummy.scale.setScalar(sphereRadius)
      dummy.updateMatrix()
      mesh.setMatrixAt(i, dummy.matrix)
      mesh.setColorAt(i, isSelected ? colorSelected : (node.type === 'subcortical' ? colorSubcortical : colorCortical))
    }

    mesh.instanceMatrix.needsUpdate = true
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
    mesh.computeBoundingSphere()
  }, [resolvedNodes, selectedNodeId, nodeScale, showNodes, status, showIn3D])

  const handleNodeClick = (node: EnigmaNode, e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation()
    const { targetId } = enigmaNodeClickTarget(node)
    setSelectedNodeId(targetId)
    setTargetBounds(enigmaNodeBounds(node))
  }

  if (status !== 'ready' || !showIn3D) return null

  return (
    <group name="EnigmaScene">
      {showTracts && (
        <lineSegments geometry={tractGeometry}>
          <primitive object={shaderMaterial} ref={shaderMaterialRef} attach="material" />
        </lineSegments>
      )}

      {showNodes && resolvedNodes.length > 0 && (
        <instancedMesh
          ref={instancedNodesRef}
          name="EnigmaRegionNodes"
          args={[undefined, undefined, resolvedNodes.length]}
          onClick={(e) => {
            if (e.instanceId !== undefined && resolvedNodes[e.instanceId]) {
              handleNodeClick(resolvedNodes[e.instanceId].node, e)
            }
          }}
        >
          <sphereGeometry args={[1, 16, 16]} />
          <meshBasicMaterial color="#ffffff" transparent opacity={0.85} />
        </instancedMesh>
      )}
    </group>
  )
}
