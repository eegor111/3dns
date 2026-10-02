import { useGLTF, Html, Center } from '@react-three/drei';
import React, { Suspense, useEffect } from 'react';
import * as THREE from 'three';
import { useDataPipelineStore } from './store';
import { useStore } from '../../store/useStore';

class ModelErrorBoundary extends React.Component<{ children: React.ReactNode }, { hasError: boolean }> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(_: any) {
    return { hasError: true };
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo) {
    console.error("3DNS Model Load Error:", error);
    console.error("Error Info:", errorInfo);
  }

  render() {
    if (this.state.hasError) {
      return (
        <Html center>
          <div style={{ color: '#f44336', backgroundColor: 'rgba(0,0,0,0.8)', padding: '5px 10px', borderRadius: '4px', fontSize: '12px', whiteSpace: 'nowrap' }}>
            Failed to load model
          </div>
        </Html>
      );
    }
    return this.props.children;
  }
}

function ModelViewer({ url, snapCamera = false }: { url: string, snapCamera?: boolean }) {
  const { scene } = useGLTF(url);
  const setTargetBounds = useStore(state => state.setTargetBounds);
  
  // We clone the scene so we can mutate materials if needed without affecting cache
  // Memoize it so it doesn't trigger re-renders or infinite useEffect loops
  const clonedScene = React.useMemo(() => {
    const s = scene.clone();
    s.traverse((node: any) => {
      if (node.isMesh && node.material) {
        // Clone the material to avoid affecting other instances
        node.material = node.material.clone();
        node.material.transparent = true;
        node.material.opacity = 0.8;
        
        // Add a wireframe overlay to see the mesh geometry
        const wireframeMaterial = new THREE.MeshBasicMaterial({ 
          color: 0x00ffcc, 
          wireframe: true,
          transparent: true,
          opacity: 0.3
        });
        const wireframe = new THREE.Mesh(node.geometry, wireframeMaterial);
        node.add(wireframe);
      }
    });
    return s;
  }, [scene]);

  useEffect(() => {
    if (!snapCamera) return;
    
    const box = new THREE.Box3().setFromObject(clonedScene);
    const sphere = box.getBoundingSphere(new THREE.Sphere());
    setTargetBounds({
      center: [sphere.center.x, sphere.center.y, sphere.center.z],
      radius: sphere.radius
    });
    
    // Cleanup zoom when unmounting this model (if desired, or leave it)
    return () => setTargetBounds(null);
  }, [clonedScene, setTargetBounds, snapCamera]);

  // We no longer need <Center> because our global CameraController will zoom and pan exactly to this object's true position in space!
  return <primitive object={clonedScene} />;
}

export function DataPipelineScene() {
  const { selectedNode, previewManifest, renderManifest, previewActive } = useDataPipelineStore();
  
  if (!previewActive) {
    return null;
  }
  
  if (!selectedNode) {
    const renderedNames = Object.keys(renderManifest || {}).filter(k => renderManifest[k]);
    
    if (renderedNames.length === 0) {
      return (
        <Html center>
          <div style={{ color: '#888', whiteSpace: 'nowrap', backgroundColor: 'rgba(0,0,0,0.5)', padding: '10px', borderRadius: '8px', textAlign: 'center' }}>
            <p style={{ margin: '0 0 5px 0' }}>No Production Models Available</p>
            <p style={{ margin: 0, fontSize: '11px', color: '#666' }}>Process models in the pipeline to build your full assembly.</p>
          </div>
        </Html>
      );
    }
    
    return (
      <group>
        {renderedNames.map(name => {
          const glbFilename = `${name.replace(/ /g, '_').replace(/:/g, '')}.glb`;
          const url = `/models/production/${glbFilename}`;
          return (
            <ModelErrorBoundary key={name}>
              <Suspense fallback={null}>
                <ModelViewer url={url} />
              </Suspense>
            </ModelErrorBoundary>
          );
        })}
      </group>
    );
  }
  
  const isPreview = previewManifest ? previewManifest[selectedNode.name] : false;
  const isRendered = renderManifest ? renderManifest[selectedNode.name] : false;
  
  if (!isPreview && !isRendered) {
    return (
      <Html center>
        <div style={{ color: '#888', whiteSpace: 'nowrap', backgroundColor: 'rgba(0,0,0,0.5)', padding: '10px', borderRadius: '8px' }}>
          {selectedNode.type === 'collection' 
            ? `Collection selected. Select a child mesh to view.` 
            : `Model not processed yet. Queue for preview first.`}
        </div>
      </Html>
    );
  }
  
  const glbFilename = `${selectedNode.name.replace(/ /g, '_').replace(/:/g, '')}.glb`;
  
  // Prefer the rendered production model if it exists, otherwise fall back to the raw preview
  const url = isRendered ? `/models/production/${glbFilename}` : `/engine-data/preview/${glbFilename}`;
  
  return (
    <group>
      <ModelErrorBoundary>
        <Suspense fallback={<Html center><div style={{color:'white'}}>Loading model...</div></Html>}>
          <ModelViewer url={url} snapCamera={true} />
        </Suspense>
      </ModelErrorBoundary>
    </group>
  );
}
