import { useStore } from '../../store/useStore'
import { hierarchyData } from '../../store/entityRegistry'
import { Bone, Activity, Dumbbell, Heart, Box } from 'lucide-react'

export const SettingsPanel = () => {
  const { visibleSystems, toggleSystem } = useStore()

  // Helper to map dynamic systems to icons
  const getIconForSystem = (name: string) => {
    const n = name.toLowerCase()
    if (n.includes('skeletal') || n.includes('bone')) return Bone
    if (n.includes('nervous')) return Activity
    if (n.includes('muscular')) return Dumbbell
    if (n.includes('visceral') || n.includes('organ') || n.includes('internal')) return Heart
    return Box
  }

  return (
    <>
      <h3>Settings</h3>

      <h4>Load on Startup (untoggle to save resources)</h4>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
        {hierarchyData.children.map((sys: any) => {
          const displayName = sys.name.replace(/^\d+:\s*/, '') // Strip "1: ", "8: " etc.
          const Icon = getIconForSystem(sys.name)

          // Default to false for everything except nervous system if no cookie/state exists
          const isVisible = visibleSystems[sys.id] !== undefined
            ? visibleSystems[sys.id]
            : sys.name.toLowerCase().includes('nervous')

          return (
            <label key={sys.id} style={{ fontSize: '12px', display: 'flex', alignItems: 'center', gap: '8px' }}>
              <input
                type="checkbox"
                checked={isVisible}
                onChange={() => toggleSystem(sys.id, !isVisible)}
              />
              <Icon size={14} /> {displayName}
            </label>
          )
        })}
      </div>
    </>
  )
}
