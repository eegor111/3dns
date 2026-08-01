import { useGLTF } from '@react-three/drei';
import { useEffect } from 'react';
import * as THREE from 'three';
import { useDataPipelineStore } from './store';

function ModelViewer({ url }: { url: string }) {
  const { scene } = useGLTF(url);
  const setMetadata = useDataPipelineStore(state => state.setMetadata);
  
  useEffect(() => {
    if (scene) {
      let vertexCount = 0;
      let meshCount = 0;
      const materials = new Set<string>();
      
      scene.traverse((child) => {
        if ((child as THREE.Mesh).isMesh) {
          const mesh = child as THREE.Mesh;
          meshCount++;
          if (mesh.geometry && mesh.geometry.attributes.position) {
            vertexCount += mesh.geometry.attributes.position.count;
          }
          if (mesh.material) {
            const matName = (mesh.material as THREE.Material).name || 'Unnamed Material';
            materials.add(matName);
          }
        }
      });
      
      setMetadata({
        fileName: url,
        fileSize: 0,
        vertexCount,
        meshCount,
        materials: Array.from(materials)
      });
    }
  }, [scene, url, setMetadata]);

  return <primitive object={scene} />;
}

export function DataPipelineScene() {
  const fileUrl = useDataPipelineStore(state => state.fileUrl);
  
  if (!fileUrl) return null;
  
  return (
    <group>
      <ModelViewer url={fileUrl} />
    </group>
  );
}
