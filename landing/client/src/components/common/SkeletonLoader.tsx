import React from 'react';
import BrandLogoLoader from './BrandLogoLoader';

interface SkeletonLoaderProps {
  type?: 'card' | 'section' | 'terminal' | 'metric';
  label?: string;
  className?: string;
}

export const SkeletonLoader: React.FC<SkeletonLoaderProps> = ({
  type = 'card',
  label,
  className = '',
}) => {
  if (type === 'section') {
    return (
      <div className={`w-full max-w-7xl mx-auto py-16 px-4 flex flex-col items-center justify-center ${className}`}>
        <BrandLogoLoader size="md" label={label || 'Loading section...'} />
      </div>
    );
  }

  if (type === 'terminal') {
    return (
      <div className={`h-80 w-full bg-dark-950 rounded-2xl border border-white/[0.06] p-6 flex flex-col items-center justify-center ${className}`}>
        <BrandLogoLoader size="lg" label={label || 'Initializing AI Job Hunt runtime...'} />
      </div>
    );
  }

  return (
    <div className={`h-44 bg-dark-800 border border-white/[0.06] rounded-2xl p-6 flex items-center justify-center ${className}`}>
      <BrandLogoLoader size="sm" label={label} />
    </div>
  );
};

export default SkeletonLoader;
