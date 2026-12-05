import { Choice } from '@core/ui'
import { useRenderStore } from '../renderStore'
import { MATCAPS } from './matcapLibrary'

const OPTIONS = MATCAPS.map(m => ({ value: m.id, label: m.label }))

/** MatCap picker: the fixed set of local, neutral matcaps (see matcapLibrary.ts) */
export function MatcapControl() {
  const matcapId = useRenderStore(s => s.matcapId)
  return (
    <Choice
      label="MatCap"
      description="Baked sphere lighting applied to every surface"
      options={OPTIONS}
      layout="dropdown"
      value={matcapId}
      onChange={(id) => useRenderStore.setState({ matcapId: id })}
    />
  )
}
