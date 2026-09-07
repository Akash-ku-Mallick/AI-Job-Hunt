import React from 'react';

interface ScoreMeterProps {
  score: number; // 0 to 100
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

  // Determine accent color matching the light bronze scale
  const color = score >= 85 ? '#c96e36' : score >= 70 ? '#d48b5e' : '#dfa886';

  return (
    <div className="flex flex-col items-center justify-center p-5 rounded-3xl bg-[#faf1eb] border border-[#eac5ae] shadow-bronze-sm">
      <div className="relative flex items-center justify-center" style={{ width: size, height: size }}>
        <svg className="transform -rotate-90" width={size} height={size}>
          {/* Background track circle */}
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            stroke="#f4e2d7"
            strokeWidth={strokeWidth}
            fill="transparent"
          />
          {/* Dynamic progress circle */}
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
          />
        </svg>

        {/* Center Percentage Display */}
        <div className="absolute flex flex-col items-center justify-center">
          <span className="text-2xl sm:text-3xl font-black tracking-tight" style={{ color }}>
            {score}%
          </span>
          <span className="text-[10px] uppercase font-mono font-bold text-[#794220]">
            {score >= 85 ? 'Optimal' : 'Good Fit'}
          </span>
        </div>
      </div>

      <div className="text-center mt-3">
        <div className="text-xs font-bold text-[#28160b]">{label}</div>
        {sublabel && <div className="text-[10px] text-[#794220] font-mono mt-0.5">{sublabel}</div>}
      </div>
    </div>
  );
};

export default ScoreMeter;
