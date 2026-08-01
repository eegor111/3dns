import { ReactNode } from 'react';

export interface EngineSidebarPanel {
  id: string;
  icon: React.ElementType;
  label: string;
  component: React.FC;
  defaultPosition: 'left' | 'right';
}

export interface AppEngine {
  id: string;
  name: string;
  description: string;
  icon: React.ElementType;
  
  // Custom panels this engine injects into the activity bars
  sidebarPanels?: EngineSidebarPanel[];
  
  // Custom bottom panel specifically for this engine
  bottomPanel?: React.FC;
  
  // Custom floating menus (overlay)
  floatingMenu?: React.FC;
  
  // The 3D Component that renders inside the <Canvas>
  sceneComponent?: React.FC;
  
  // Lifecycle
  onActivate?: () => void;
  onDeactivate?: () => void;
}
