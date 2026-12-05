import { SLAB_STYLE } from './slabDraw'
import type { DrawnSolid } from './slabDraw'

/** Draws one projected slab (used by the pivot gizmo): walls, then the flat face; outline lit when active */
export function SlabShape({ drawn, lit }: { drawn: DrawnSolid; lit: boolean }) {
  const stroke = lit ? SLAB_STYLE.active : SLAB_STYLE.outline
  const strokeWidth = lit ? SLAB_STYLE.activeOutlineWidth : SLAB_STYLE.outlineWidth
  return (
    <>
      {drawn.sides.map((pts, i) => (
        <polygon key={i} points={pts} fill={SLAB_STYLE.side} stroke={stroke} strokeWidth={strokeWidth} strokeLinejoin="round" />
      ))}
      {drawn.cap && (
        <path d={drawn.cap} fill={SLAB_STYLE.top} fillRule="evenodd" stroke={stroke} strokeWidth={strokeWidth} strokeLinejoin="round" />
      )}
    </>
  )
}

/** Shared svg styling for every nav control: the svg itself ignores the pointer, its painted parts catch it */
export const navSvgStyle = (dragging: boolean): React.CSSProperties => ({
  display: 'block',
  overflow: 'visible',
  pointerEvents: 'none',
  cursor: dragging ? 'grabbing' : 'grab'
})
