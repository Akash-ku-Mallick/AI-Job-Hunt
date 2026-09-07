import React from 'react';

interface BadgeProps {
  children: React.ReactNode;
  variant?: 'sage' | 'canopy' | 'flora' | 'forest';
  className?: string;
}

export const Badge: React.FC<BadgeProps> = ({
  children,
  variant = 'sage',
  className = '',
}) => {
  const variantStyles = {
    sage: 'bg-[#f4e2d7] text-[#794220] border-[#eac5ae]',
    canopy: 'bg-[#dfa886]/30 text-[#512c15] border-[#dfa886]',
    flora: 'bg-[#c96e36] text-[#faf1eb] border-[#c96e36] font-semibold',
    forest: 'bg-[#28160b] text-[#faf1eb] border-[#512c15]',
  };

  return (
    <span
      className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-mono border transition-colors ${variantStyles[variant]} ${className}`}
    >
      {children}
    </span>
  );
};

export default Badge;
