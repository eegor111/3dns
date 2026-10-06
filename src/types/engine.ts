import { ReactNode } from 'react';

export interface ModuleSidebarPanel {
  id: string;
  icon: React.ElementType;
  label: string;
  component: React.FC;
  defaultPosition: 'left' | 'right';
}

export interface AppModule {
  id: string;
  name: string;
  description: string;
  icon: React.ElementType;
  
  // Custom panels this module injects into the activity bars
  sidebarPanels?: ModuleSidebarPanel[];
  
  // Custom bottom panel specifically for this module
  bottomPanel?: React.FC;
  
  // Custom floating menus (overlay)
  floatingMenu?: React.FC;
  
  // The 3D Component that renders inside the <Canvas>
  sceneComponent?: React.FC;
  
  // Lifecycle
  onActivate?: () => void;
  onDeactivate?: () => void;
}
