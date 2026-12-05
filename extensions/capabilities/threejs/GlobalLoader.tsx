import { useEffect } from 'react'
import { useProgress } from '@react-three/drei'
import { endTask, startTask, updateTask } from '@core/store'

const TASK_ID = 'threejs:download'

/**
 * Bridges three.js file downloads (drei's useProgress) into Core's loading-task card.
 * Renders nothing itself; the card is drawn by Core so every kind of loading shows in one place.
 */
export const GlobalLoader = () => {
  const { active, loaded, total, item } = useProgress()

  useEffect(() => {
    if (!active) {
      endTask(TASK_ID)
      return
    }
    startTask(TASK_ID, 'Downloading 3D models', total)
  }, [active, total])

  useEffect(() => {
    if (active) updateTask(TASK_ID, { done: loaded, total, detail: item ? item.split('/').pop() : undefined })
  }, [active, loaded, total, item])

  useEffect(() => () => endTask(TASK_ID), [])
  return null
}
