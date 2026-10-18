import React from 'react';

interface RegionIconProps {
  isExpanded?: boolean;
  color?: string;
  size?: number;
  style?: React.CSSProperties;
}

export const RegionIcon: React.FC<RegionIconProps> = ({ 
  isExpanded = false, 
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
        transform: isExpanded ? 'rotate(180deg)' : 'rotate(90deg)',
        transformOrigin: 'center',
        flexShrink: 0,
        ...style 
      }}
    >
      <path 
        fill={color}
        d="m2.9806,29c-.5692,0-.979-.4772-.9806-1-.0005-.1628.0388-.3299.1249-.4885L15.1444,3.5248c.1865-.3435.521-.5248.8555-.5248s.6694.1812.8559.5248l13.0195,23.9867c.0861.1586.1251.3257.1246.4885-.0016.5228-.4111,1-.9803,1H2.9806Z"
      />
    </svg>
  );
};
