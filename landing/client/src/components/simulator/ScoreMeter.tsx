import React from 'react';

interface ScoreMeterProps {
  score: number;
  label: string;
  sublabel?: string;
  size?: number;
}

export const ScoreMeter: React.FC<ScoreMeterProps> = ({
  score,
  label,
  sublabel,
  size = 140,
}) => {
  const strokeWidth = 11;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference - (score / 100) * circumference;

  const color = score >= 85 ? '#f97316' : score >= 70 ? '#fb923c' : '#00c1ce';

  return (
    <div className="flex flex-col items-center justify-center p-5 rounded-3xl bg-dark-700 border border-white/[0.04] shadow-dark-sm">
      <div className="relative flex items-center justify-center" style={{ width: size, height: size }}>
        <svg className="transform -rotate-90" width={size} height={size}>
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            stroke="rgba(255,255,255,0.06)"
            strokeWidth={strokeWidth}
            fill="transparent"
          />
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            stroke={color}
            strokeWidth={strokeWidth}
            strokeDasharray={circumference}
            strokeDashoffset={strokeDashoffset}
            strokeLinecap="round"
            fill="transparent"
            className="transition-all duration-1000 ease-out"
            style={{ filter: `drop-shadow(0 0 8px ${color}40)` }}
          />
        </svg>

        <div className="absolute flex flex-col items-center justify-center">
          <span className="text-2xl sm:text-3xl font-black tracking-tight" style={{ color }}>
            {score}%
          </span>
          <span className="text-[10px] uppercase font-mono font-bold text-dark-300">
            {score >= 85 ? 'Optimal' : 'Good Fit'}
          </span>
        </div>
      </div>

      <div className="text-center mt-3">
        <div className="text-xs font-bold text-dark-50">{label}</div>
        {sublabel && <div className="text-[10px] text-dark-300 font-mono mt-0.5">{sublabel}</div>}
      </div>
    </div>
  );
};

export default ScoreMeter;
