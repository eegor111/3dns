import React from 'react';

interface AssemblyIconProps {
  isExpanded?: boolean;
  color?: string;
  size?: number;
  style?: React.CSSProperties;
}

export const AssemblyIcon: React.FC<AssemblyIconProps> = ({ 
  color = 'currentColor',
  size = 14,
  style = {}
}) => {
  return (
    <svg 
      xmlns="http://www.w3.org/2000/svg" 
      viewBox="0 0 32 32"
      style={{ 
        width: size, 
        height: size, 
        flexShrink: 0,
        ...style 
      }}
    >
      <polygon 
        points="16,3 29,16 16,29 3,16"
        fill="transparent"
        stroke={color}
        strokeWidth="3"
        strokeLinejoin="round"
      />
    </svg>
  );
};
