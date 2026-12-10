import React, { useId } from 'react';

export interface BrandLogoLoaderProps {
  size?: 'sm' | 'md' | 'lg';
  label?: string;
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<BrandLogoLoaderProps['size']>, string> = {
  sm: 'w-10 h-10',
  md: 'w-14 h-14',
  lg: 'w-20 h-20',
};

/**
 * Animated fill loader built directly from /public/logo.svg vector paths.
 */
export const BrandLogoLoader: React.FC<BrandLogoLoaderProps> = ({
  size = 'md',
  label,
  className = '',
}) => {
  const uid = useId().replace(/:/g, '');
  const flowGradId = `logo-flow-${uid}`;
  const clipId = `logo-fill-clip-${uid}`;

  return (
    <div
      role="status"
      aria-live="polite"
      aria-label={label || 'Loading'}
      className={`inline-flex flex-col items-center justify-center gap-3 ${className}`}
    >
      <div
        className={`${SIZE_CLASSES[size]} relative rounded-2xl border border-white/[0.08] shadow-dark-md overflow-hidden`}
      >
        <svg
          xmlns="http://www.w3.org/2000/svg"
          viewBox="0 0 256 256"
          width="100%"
          height="100%"
          fill="none"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id={flowGradId} x1="0%" y1="50%" x2="100%" y2="50%">
              <stop offset="0%" stopColor="#6366F1" />
              <stop offset="100%" stopColor="#38BDF8" />
            </linearGradient>
            <clipPath id={clipId}>
              <rect
                x="0"
                y="0"
                width="224"
                height="130"
                className="logo-fill-rect"
              />
            </clipPath>
          </defs>

          <rect width="256" height="256" rx="56" fill="#0B0E14" />

          {/* Ghost / Unfilled base silhouette */}
          <g transform="translate(23, 72)" opacity="0.18">
            <path
              d="M8 12 H112 C116 12 119 15 118 19 L114 31 C113 34 110 36 107 36 H8 C3.58 36 0 32.42 0 28 V20 C0 15.58 3.58 12 8 12 Z"
              fill="#FFFFFF"
            />
            <path
              d="M8 76 H107 C110 76 113 78 114 81 L118 93 C119 97 116 100 112 100 H8 C3.58 100 0 96.42 0 92 V84 C0 79.58 3.58 76 8 76 Z"
              fill="#FFFFFF"
            />
            <path
              d="M4 49 H148 L138 22 C136.5 18 141 14.5 144.5 17 L186 46 L172 56 L186 66 L144.5 95 C141 97.5 136.5 94 138 90 L148 63 H4 C1.79 63 0 61.21 0 59 V53 C0 50.79 1.79 49 4 49 Z"
              fill={`url(#${flowGradId})`}
            />
            <path
              d="M196 42 C197.5 50.5 201.5 54.5 210 56 C201.5 57.5 197.5 61.5 196 70 C194.5 61.5 190.5 57.5 182 56 C190.5 54.5 194.5 50.5 196 42 Z"
              fill="#38BDF8"
            />
          </g>

          {/* Animated Filled Layer */}
          <g transform="translate(23, 72)" clipPath={`url(#${clipId})`}>
            <path
              d="M8 12 H112 C116 12 119 15 118 19 L114 31 C113 34 110 36 107 36 H8 C3.58 36 0 32.42 0 28 V20 C0 15.58 3.58 12 8 12 Z"
              fill="#FFFFFF"
            />
            <path
              d="M8 76 H107 C110 76 113 78 114 81 L118 93 C119 97 116 100 112 100 H8 C3.58 100 0 96.42 0 92 V84 C0 79.58 3.58 76 8 76 Z"
              fill="#FFFFFF"
            />
            <path
              d="M4 49 H148 L138 22 C136.5 18 141 14.5 144.5 17 L186 46 L172 56 L186 66 L144.5 95 C141 97.5 136.5 94 138 90 L148 63 H4 C1.79 63 0 61.21 0 59 V53 C0 50.79 1.79 49 4 49 Z"
              fill={`url(#${flowGradId})`}
            />
            <path
              d="M196 42 C197.5 50.5 201.5 54.5 210 56 C201.5 57.5 197.5 61.5 196 70 C194.5 61.5 190.5 57.5 182 56 C190.5 54.5 194.5 50.5 196 42 Z"
              fill="#38BDF8"
            />
          </g>
        </svg>
      </div>

      {label && (
        <span className="text-xs font-mono text-dark-200 tracking-wide">
          {label}
        </span>
      )}
    </div>
  );
};

export default BrandLogoLoader;
