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
  size = 130,
}) => {
  const strokeWidth = 10;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference - (score / 100) * circumference;

  const color = score >= 85 ? '#f97316' : score >= 70 ? '#fb923c' : '#00c1ce';

  return (
    <div className="flex flex-col items-center justify-center p-4 rounded-xl bg-dark-800 border border-white/[0.06]">
      <div className="relative flex items-center justify-center" style={{ width: size, height: size }}>
        <svg className="-rotate-90" width={size} height={size} aria-hidden="true">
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
            className="transition-[stroke-dashoffset,stroke] duration-300 ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:transition-none"
          />
        </svg>

        <div className="absolute flex flex-col items-center justify-center">
          <span className="text-2xl font-semibold tracking-tight tabular-nums" style={{ color }}>
            {score}%
          </span>
          <span className="text-[11px] font-mono text-dark-300">
            {score >= 85 ? 'Optimal' : 'Good fit'}
          </span>
        </div>
      </div>

      <div className="text-center mt-3">
        <div className="text-xs font-semibold text-dark-50">{label}</div>
        {sublabel && <div className="text-[11px] text-dark-300 font-mono mt-0.5">{sublabel}</div>}
      </div>
    </div>
  );
};

export default ScoreMeter;
