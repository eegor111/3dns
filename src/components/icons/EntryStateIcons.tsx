import React from 'react'

interface IconProps {
  color?: string
  size?: number
  style?: React.CSSProperties
}

const svgStyle = (size: number, style: React.CSSProperties): React.CSSProperties => ({
  width: size,
  height: size,
  flexShrink: 0,
  ...style
})

/** Corner brackets of a square: a mesh exists but can't be drawn right now (e.g. its chunk isn't shipped) */
export const CornersIcon: React.FC<IconProps> = ({ color = 'currentColor', size = 14, style = {} }) => (
  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" style={svgStyle(size, style)}>
    <path
      d="M5 12V5h7 M20 5h7v7 M27 20v7h-7 M12 27H5v-7"
      fill="none"
      stroke={color}
      strokeWidth="3"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
)

/** Small dot: a real structure with no 3D model */
export const DotIcon: React.FC<IconProps> = ({ color = 'currentColor', size = 14, style = {} }) => (
  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" style={svgStyle(size, style)}>
    <circle cx="16" cy="16" r="3.5" fill={color} />
  </svg>
)

/** Two and a half lines of text: an entry that is only something to read (a term, a cell type) */
export const LinesIcon: React.FC<IconProps> = ({ color = 'currentColor', size = 14, style = {} }) => (
  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" style={svgStyle(size, style)}>
    <path
      d="M6 9h20 M6 16h20 M6 23h11"
      fill="none"
      stroke={color}
      strokeWidth="3"
      strokeLinecap="round"
    />
  </svg>
)
