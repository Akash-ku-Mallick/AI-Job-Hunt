import React from 'react';

interface BadgeProps {
  children: React.ReactNode;
  variant?: 'default' | 'accent' | 'cyan' | 'dark';
  className?: string;
}

export const Badge: React.FC<BadgeProps> = ({
  children,
  variant = 'default',
  className = '',
}) => {
  const variantStyles = {
    default: 'bg-dark-700 text-dark-200 border-white/[0.06]',
    accent: 'bg-accent/10 text-accent border-accent/20',
    cyan: 'bg-cyan/10 text-cyan border-cyan/20',
    dark: 'bg-dark-900 text-dark-100 border-white/[0.04]',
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
