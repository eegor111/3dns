import type { ReactNode } from 'react'
import { useRenderStore } from '../renderStore'
import type { NavAction } from '../renderStore'
import { SLAB_STYLE } from './slabDraw'
import { useNavInput } from './navInput'
import { navSvgStyle } from './SlabPad'

/** Button size in px */
export const NAV_BUTTON = 44
const RING_WIDTH = 1.5
const ICON_IDLE = '#9a9a9a'

interface NavButtonProps {
  /** Draws the icon in the given color, inside a NAV_BUTTON × NAV_BUTTON box */
  icon: (color: string) => ReactNode
  onDrag: (dx: number, dy: number) => void
  onWheel: (dx: number, dy: number) => void
  /** Also lights up whenever this action happens anywhere (canvas drag, keyboard, touchpad) */
  navAction: NavAction
  title: string
}

/**
 * Round navigation button (orbit, move, zoom). The whole circle is one control: drag or scroll on it.
 * Icon turns fully yellow while hovered, dragged, or while the same navigation happens on the canvas.
 */
export function NavButton({ icon, onDrag, onWheel, navAction, title }: NavButtonProps) {
  const { active, dragging, svgProps, partProps } = useNavInput<'button'>({
    onDrag: (_k, dx, dy) => onDrag(dx, dy),
    onWheel: (_k, dx, dy) => onWheel(dx, dy),
    navAction
  })
  const inUse = useRenderStore(s => s.activeNavAction === navAction)
  const lit = active !== null || inUse

  const r = NAV_BUTTON / 2
  return (
    <svg width={NAV_BUTTON} height={NAV_BUTTON} {...svgProps} style={navSvgStyle(dragging !== null)}>
      <title>{title}</title>
      <g style={{ pointerEvents: 'visiblePainted' }} {...partProps('button')}>
        {/* Round background: the hit area for the whole button */}
        <circle
          cx={r} cy={r} r={r - RING_WIDTH}
          style={{ fill: 'var(--bg-elevated)', stroke: 'var(--ui-border)' }}
          strokeWidth={RING_WIDTH}
        />
        {icon(lit ? SLAB_STYLE.active : ICON_IDLE)}
      </g>
    </svg>
  )
}

// --- Icons (44 px box, center 22) ---------------------------------------

const C = NAV_BUTTON / 2

/** Flat ring seen at an angle */
export const orbitIcon = (color: string) => (
  <ellipse cx={C} cy={C} rx={13} ry={6} fill="none" stroke={color} strokeWidth={3.5} />
)

/** Two two-way arrows crossing, joined in the middle */
export const moveIcon = (color: string) => {
  const tip = 15, neck = 9, head = 6, shaft = 2.2
  // One arm (pointing right), starting at its inner corner
  const quarter: [number, number][] = [[shaft, -shaft], [neck, -shaft], [neck, -head], [tip, 0], [neck, head], [neck, shaft]]
  // Repeat one quarter turned 4 times around the center (x right, y down)
  const pts: [number, number][] = []
  for (let k = 0; k < 4; k++) {
    for (const [x, y] of quarter) {
      const [rx, ry] = k === 0 ? [x, y] : k === 1 ? [-y, x] : k === 2 ? [-x, -y] : [y, -x]
      pts.push([rx, ry])
    }
  }
  return <polygon points={pts.map(([x, y]) => `${C + x},${C + y}`).join(' ')} fill={color} />
}

/** Magnifying glass */
export const zoomIcon = (color: string) => (
  <>
    <circle cx={C - 3} cy={C - 3} r={8} fill="none" stroke={color} strokeWidth={3.5} />
    <line x1={C + 3} y1={C + 3} x2={C + 11} y2={C + 11} stroke={color} strokeWidth={4.5} strokeLinecap="round" />
  </>
)
