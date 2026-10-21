import React from 'react';

interface SkeletonLoaderProps {
  type?: 'card' | 'section' | 'terminal' | 'metric';
  className?: string;
}

export const SkeletonLoader: React.FC<SkeletonLoaderProps> = ({
  type = 'card',
  className = '',
}) => {
  if (type === 'section') {
    return (
      <div className={`w-full max-w-7xl mx-auto py-16 px-4 animate-pulse ${className}`}>
        <div className="h-6 w-32 bg-dark-700 rounded-full mx-auto mb-4" />
        <div className="h-10 w-96 max-w-full bg-dark-700 rounded-lg mx-auto mb-4" />
        <div className="h-5 w-80 max-w-full bg-dark-800 rounded mx-auto mb-12" />
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <div className="h-48 bg-dark-800 border border-white/[0.04] rounded-2xl" />
          <div className="h-48 bg-dark-800 border border-white/[0.04] rounded-2xl" />
          <div className="h-48 bg-dark-800 border border-white/[0.04] rounded-2xl" />
        </div>
      </div>
    );
  }

  if (type === 'terminal') {
    return (
      <div className={`h-80 w-full bg-dark-950 rounded-2xl border border-white/[0.06] p-6 animate-pulse ${className}`}>
        <div className="flex gap-2 mb-6">
          <div className="w-3 h-3 rounded-full bg-dark-600" />
          <div className="w-3 h-3 rounded-full bg-dark-600" />
          <div className="w-3 h-3 rounded-full bg-dark-600" />
        </div>
        <div className="space-y-3">
          <div className="h-4 w-3/4 bg-dark-700 rounded" />
          <div className="h-4 w-1/2 bg-dark-800 rounded" />
          <div className="h-4 w-5/6 bg-dark-700 rounded" />
          <div className="h-4 w-2/3 bg-dark-800 rounded" />
        </div>
      </div>
    );
  }

  return (
    <div className={`h-44 bg-dark-800 border border-white/[0.06] rounded-2xl p-6 animate-pulse ${className}`}>
      <div className="w-10 h-10 rounded-xl bg-dark-700 mb-4" />
      <div className="h-5 w-40 bg-dark-600 rounded mb-2" />
      <div className="h-4 w-full bg-dark-700 rounded" />
    </div>
  );
};

export default SkeletonLoader;
