import { useRef, useMemo, useEffect } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { useConnectomeStore, nodeEntityIds, type ConnectomeNode } from './connectomeStore'
import { buildAnatomicalTractCurve } from './utils/waypointRouter'
import { useStore } from '../../store/useStore'

// Custom GLSL Shader for Glowing Streamer Action Potentials
const StreamerShader = {
  uniforms: {
    uTime: { value: 0 },
    uSpeed: { value: 1.0 },
    uIntensity: { value: 1.0 },
    uDirection: { value: 1.0 }, // 1.0 = efferent, -1.0 = afferent, 0.0 = bidirectional
    uGoldColor: { value: new THREE.Color('#FFD700') },
    uCyanColor: { value: new THREE.Color('#00FFFF') }
  },
  vertexShader: `
    attribute float aProgress;
    attribute float aPersistence;
    attribute vec3 aColor;
    varying float vProgress;
    varying float vPersistence;
    varying vec3 vColor;

    void main() {
      vProgress = aProgress;
      vPersistence = aPersistence;
      vColor = aColor;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    uniform float uTime;
    uniform float uSpeed;
    uniform float uIntensity;
    uniform float uDirection;
    uniform vec3 uGoldColor;
    uniform vec3 uCyanColor;

    varying float vProgress;
    varying float vPersistence;
    varying vec3 vColor;

    void main() {
      // Base line color: use explicit vColor if passed, otherwise fall back to persistence-weighted mix
      float pFactor = clamp(vPersistence / 100.0, 0.0, 1.0);
      vec3 baseColor = length(vColor) > 0.05 ? vColor : mix(uCyanColor, uGoldColor, pFactor);
      float baseAlpha = mix(0.12, 0.40, pFactor);

      // Streamer pulse traveling along normalized curve (0.0 to 1.0)
      float streamerPos = fract(uTime * uSpeed * 0.45);
      
      float dist = fract(vProgress - streamerPos);
      if (uDirection < -0.5) {
        // Afferent (sensory flow: target -> source)
        dist = fract((1.0 - vProgress) - streamerPos);
      } else if (abs(uDirection) < 0.1) {
        // Bidirectional (mixed nerve dual-traffic counter-flow)
        dist = min(fract(vProgress - streamerPos), fract((1.0 - vProgress) - streamerPos));
      }

      // Exponential tail decay for plasma comet streamer
      float comet = exp(-dist * 18.0) * step(0.0, dist);
      
      vec3 finalColor = mix(baseColor, vec3(1.0, 1.0, 1.0), comet * 0.9);
      float finalAlpha = clamp(baseAlpha + comet * 0.85 * uIntensity, 0.0, 1.0);

      gl_FragColor = vec4(finalColor, finalAlpha);
    }
  `
}

export function ConnectomeScene() {
  const {
    nodes,
    activeEdges,
    tractBundleMap,
    curveMode,
    streamerSpeed,
    streamerDirection,
    streamerIntensity,
    nodeScale,
    showNodes,
    showTracts,
    nerveBundles,
    showBodyNerves,
    activeNerveBundleId,
    isEnabled,
    isLoaded,
    loadConnectome
  } = useConnectomeStore()

  // The scene fetches its own data whenever the switch is on, so a remembered "on" draws after reload
  // without first opening the Connectome panel. loadConnectome() does nothing if already loaded.
  useEffect(() => {
    if (isEnabled) loadConnectome()
  }, [isEnabled, loadConnectome])

  const selectedNodeId = useStore(state => state.selectedNodeId)
  const setSelectedNodeId = useStore(state => state.setSelectedNodeId)
  const setTargetBounds = useStore(state => state.setTargetBounds)

  const lineMeshRef = useRef<THREE.LineSegments>(null)
  const shaderMaterialRef = useRef<THREE.ShaderMaterial>(null)

  // Direction uniform scalar
  const dirScalar = useMemo(() => {
    if (streamerDirection === 'afferent') return -1.0
    if (streamerDirection === 'bidirectional') return 0.0
    return 1.0 // efferent
  }, [streamerDirection])

  // Lookup map for fast node access
  const nodeMap = useMemo(() => {
    const map = new Map<string, ConnectomeNode>()
    nodes.forEach(n => {
      map.set(n.id, n)
      // Regions can share a mesh (e.g. caudal + rostral middle frontal): the first region keeps it
      for (const id of nodeEntityIds(n)) if (!map.has(id)) map.set(id, n)
    })
    return map
  }, [nodes])

  // Build the unified line segment buffer (1 Draw Call for all active tracts)
  const tractBufferGeometry = useMemo(() => {
    if (!isLoaded || activeEdges.length === 0 || !showTracts) {
      return new THREE.BufferGeometry()
    }

    const positions: number[] = []
    const progressList: number[] = []
    const persistenceList: number[] = []
    const colorList: number[] = []

    const SAMPLES = 16 // Spline resolution per tract

    activeEdges.forEach(edge => {
      const nodeA = nodeMap.get(edge.source)
      const nodeB = nodeMap.get(edge.target)
      if (!nodeA || !nodeB) return
      // Cranial safeguard: ignore unmapped/rogue coordinates below the cranial vault
      if (nodeA.center[1] < 1.4 || nodeB.center[1] < 1.4) return

      let curve: THREE.Curve<THREE.Vector3>
      const precomputed = tractBundleMap[edge.id]
      if (precomputed && precomputed.length >= 2 && curveMode !== 'straight') {
        const vPoints = precomputed.map(p => new THREE.Vector3(...p))
        curve = new THREE.CatmullRomCurve3(vPoints, false, 'centripetal', 0.5)
      } else {
        curve = buildAnatomicalTractCurve(nodeA, nodeB, curveMode === 'straight')
      }
      const points = curve.getPoints(SAMPLES)

      for (let i = 0; i < points.length - 1; i++) {
        const p1 = points[i]
        const p2 = points[i + 1]

        positions.push(p1.x, p1.y, p1.z)
        positions.push(p2.x, p2.y, p2.z)

        const prog1 = i / (points.length - 1)
        const prog2 = (i + 1) / (points.length - 1)

        progressList.push(prog1, prog2)
        persistenceList.push(edge.persistence, edge.persistence)
        // 0,0,0 signals shader to use standard persistence-weighted gradient
        colorList.push(0, 0, 0, 0, 0, 0)
      }
    })

    const geom = new THREE.BufferGeometry()
    geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
    geom.setAttribute('aProgress', new THREE.Float32BufferAttribute(progressList, 1))
    geom.setAttribute('aPersistence', new THREE.Float32BufferAttribute(persistenceList, 1))
    geom.setAttribute('aColor', new THREE.Float32BufferAttribute(colorList, 3))

    return geom
  }, [isLoaded, activeEdges, showTracts, curveMode, nodeMap, tractBundleMap])

  // Build the peripheral body nerve buffer (Single Draw Call for all nerve bundles)
  const bodyNerveBufferGeometry = useMemo(() => {
    if (!isLoaded || nerveBundles.length === 0 || !showBodyNerves) {
      return new THREE.BufferGeometry()
    }

    const positions: number[] = []
    const progressList: number[] = []
    const persistenceList: number[] = []
    const colorList: number[] = []

    const SAMPLES = 32 // High resolution for long full-body arm/spine splines

    const bundlesToRender = activeNerveBundleId
      ? nerveBundles.filter(b => b.id === activeNerveBundleId)
      : nerveBundles

    bundlesToRender.forEach(bundle => {
      if (!bundle.control_points || bundle.control_points.length < 2) return

      const bundleColor = new THREE.Color(
        bundle.modality === 'motor' ? '#FFD700' :
        bundle.modality === 'sensory' ? '#00FFFF' :
        bundle.modality === 'mixed' ? '#39FF14' :
        bundle.color || '#00FFFF'
      )

      const vPoints = bundle.control_points.map(p => new THREE.Vector3(...p))
      const curve = new THREE.CatmullRomCurve3(vPoints, false, 'centripetal', 0.5)
      const points = curve.getPoints(SAMPLES)

      for (let i = 0; i < points.length - 1; i++) {
        const p1 = points[i]
        const p2 = points[i + 1]

        positions.push(p1.x, p1.y, p1.z)
        positions.push(p2.x, p2.y, p2.z)

        const prog1 = i / (points.length - 1)
        const prog2 = (i + 1) / (points.length - 1)

        progressList.push(prog1, prog2)
        persistenceList.push(100, 100)
        colorList.push(bundleColor.r, bundleColor.g, bundleColor.b)
        colorList.push(bundleColor.r, bundleColor.g, bundleColor.b)
      }
    })

    const geom = new THREE.BufferGeometry()
    geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
    geom.setAttribute('aProgress', new THREE.Float32BufferAttribute(progressList, 1))
    geom.setAttribute('aPersistence', new THREE.Float32BufferAttribute(persistenceList, 1))
    geom.setAttribute('aColor', new THREE.Float32BufferAttribute(colorList, 3))

    return geom
  }, [isLoaded, nerveBundles, showBodyNerves, activeNerveBundleId])

  // Custom Shader Material instance (compiled once; uniforms updated in useFrame)
  const shaderMaterial = useMemo(() => {
    return new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uSpeed: { value: streamerSpeed },
        uIntensity: { value: streamerIntensity },
        uDirection: { value: dirScalar },
        uGoldColor: { value: new THREE.Color('#FFD700') },
        uCyanColor: { value: new THREE.Color('#00FFFF') }
      },
      vertexShader: StreamerShader.vertexShader,
      fragmentShader: StreamerShader.fragmentShader,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending
    })
  }, [])

  // Filtered cranial nodes for instanced rendering
  const cranialNodes = useMemo(
    () => nodes.filter(node => node.center && node.center[1] >= 1.4),
    [nodes]
  )

  const instancedNodesRef = useRef<THREE.InstancedMesh>(null)

  // Update instanced nuclei transforms and colors in a single GPU buffer
  useEffect(() => {
    const mesh = instancedNodesRef.current
    if (!mesh || !isLoaded || !isEnabled || !showNodes || cranialNodes.length === 0) return

    const dummy = new THREE.Object3D()
    const colorSelected = new THREE.Color('#00FFFF')
    const colorSubcortical = new THREE.Color('#FFD700')
    const colorCortical = new THREE.Color('#4DEEEA')

    for (let i = 0; i < cranialNodes.length; i++) {
      const node = cranialNodes[i]
      const isSelected = selectedNodeId === node.id || selectedNodeId === node.mesh_id
      const baseRadius = isSelected ? 0.006 : (node.type === 'subcortical' ? 0.004 : 0.003)
      const sphereRadius = Math.max(0.0003, baseRadius * nodeScale)

      dummy.position.set(node.center[0], node.center[1], node.center[2])
      dummy.scale.setScalar(sphereRadius)
      dummy.updateMatrix()
      mesh.setMatrixAt(i, dummy.matrix)
      mesh.setColorAt(i, isSelected ? colorSelected : (node.type === 'subcortical' ? colorSubcortical : colorCortical))
    }

    mesh.instanceMatrix.needsUpdate = true
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
    mesh.computeBoundingSphere()
  }, [cranialNodes, selectedNodeId, nodeScale, showNodes, isLoaded, isEnabled])

  // Update uniform values on every frame
  useFrame((_, delta) => {
    if (shaderMaterialRef.current) {
      shaderMaterialRef.current.uniforms.uTime.value += delta
      shaderMaterialRef.current.uniforms.uSpeed.value = streamerSpeed
      shaderMaterialRef.current.uniforms.uIntensity.value = streamerIntensity
      shaderMaterialRef.current.uniforms.uDirection.value = dirScalar
    }
  })

  const handleNodeClick = (n: ConnectomeNode, e: any) => {
    e.stopPropagation()
    const targetId = n.mesh_id || n.id
    setSelectedNodeId(targetId)
    setTargetBounds({
      center: n.center,
      radius: Math.max(n.radius || 0.03, 0.03)
    })
  }

  if (!isLoaded || !isEnabled) return null

  return (
    <group name="ConnectomeScene">
      {/* 1. Glowing Anatomical Tract Curves (Single Draw Call) */}
      {showTracts && (
        <lineSegments
          ref={lineMeshRef}
          geometry={tractBufferGeometry}
        >
          <primitive object={shaderMaterial} ref={shaderMaterialRef} attach="material" />
        </lineSegments>
      )}

      {/* 2. Glowing Nucleus Anchor Spheres (Single Instanced Draw Call) */}
      {showNodes && cranialNodes.length > 0 && (
        <instancedMesh
          ref={instancedNodesRef}
          name="NucleiAnchors"
          args={[undefined, undefined, cranialNodes.length]}
          onClick={(e) => {
            if (e.instanceId !== undefined && cranialNodes[e.instanceId]) {
              handleNodeClick(cranialNodes[e.instanceId], e)
            }
          }}
        >
          <sphereGeometry args={[1, 16, 16]} />
          <meshBasicMaterial
            color="#ffffff"
            transparent
            opacity={0.85}
          />
        </instancedMesh>
      )}

      {/* 3. Canonical Peripheral Body Nerve Highways (Single Draw Call) */}
      {showBodyNerves && nerveBundles.length > 0 && (
        <lineSegments
          geometry={bodyNerveBufferGeometry}
        >
          <primitive object={shaderMaterial} attach="material" />
        </lineSegments>
      )}
    </group>
  )
}
