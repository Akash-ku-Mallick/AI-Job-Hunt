import React from 'react';

export const CandidateStudyIllustration: React.FC<{ className?: string }> = ({
  className = 'w-full h-auto max-h-72',
}) => {
  return (
    <svg
      viewBox="0 0 360 300"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      {/* Background geometric accents */}
      <circle cx="50" cy="80" r="14" fill="rgba(249,115,22,0.1)" />
      <circle cx="320" cy="180" r="10" fill="rgba(255,255,255,0.06)" />
      <rect x="290" y="50" width="24" height="24" rx="6" transform="rotate(25 290 50)" fill="rgba(249,115,22,0.14)" />

      {/* Stacked Books */}
      <rect x="100" y="245" width="85" height="14" rx="3" fill="#f97316" stroke="#3f3f46" strokeWidth="2.5" />
      <rect x="95" y="259" width="95" height="14" rx="3" fill="#27272a" stroke="#3f3f46" strokeWidth="2.5" />
      <rect x="90" y="273" width="105" height="16" rx="3" fill="#ea580c" stroke="#3f3f46" strokeWidth="2.5" />

      {/* Lower Body */}
      <path
        d="M130 200 C 130 200, 165 200, 195 210 C 215 218, 225 240, 220 260 L 195 260 C 190 235, 175 225, 155 220 L 130 220 Z"
        fill="#27272a"
        stroke="#52525b"
        strokeWidth="2.5"
        strokeLinejoin="round"
      />
      {/* Shoes */}
      <path d="M210 260 L240 260 C245 260, 248 265, 245 272 L215 272 Z" fill="#18181b" stroke="#52525b" strokeWidth="2.5" />

      {/* Torso */}
      <path
        d="M110 145 C110 130, 130 120, 155 120 C180 120, 195 130, 195 145 L190 215 L120 215 Z"
        fill="#f97316"
        stroke="#52525b"
        strokeWidth="2.5"
        strokeLinejoin="round"
      />

      {/* Arms */}
      <path
        d="M125 145 C125 165, 145 180, 175 175 L195 170"
        fill="none"
        stroke="#52525b"
        strokeWidth="3.5"
        strokeLinecap="round"
      />

      {/* Head */}
      <circle cx="145" cy="95" r="18" fill="#a1a1aa" stroke="#52525b" strokeWidth="2.5" />
      {/* Hair */}
      <path d="M130 90 C130 75, 155 75, 160 85 C162 78, 150 72, 135 78 Z" fill="#18181b" />
      {/* Glasses */}
      <rect x="145" y="90" width="12" height="8" rx="2" fill="none" stroke="#fafafa" strokeWidth="2" />

      {/* Laptop */}
      <path d="M165 190 L230 190 L220 145 L175 145 Z" fill="#18181b" stroke="#52525b" strokeWidth="2.5" />
      {/* Screen */}
      <rect x="178" y="150" width="38" height="34" rx="2" fill="#09090b" />
      <path d="M184 165 Q192 155 200 168 T212 162" fill="none" stroke="#f97316" strokeWidth="2" />
      {/* Laptop Base */}
      <path d="M155 190 L240 190 L235 196 L160 196 Z" fill="#27272a" stroke="#52525b" strokeWidth="2" />

      {/* Document Status Card */}
      <rect x="250" y="80" width="40" height="30" rx="6" fill="#1f1f23" stroke="#52525b" strokeWidth="2" />
      <line x1="256" y1="90" x2="284" y2="90" stroke="#71717a" strokeWidth="2" strokeLinecap="round" />
      <line x1="256" y1="98" x2="274" y2="98" stroke="#f97316" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
};

interface ScoreBreakdownChartProps {
  matchScore: number;
  acceptanceChance: number;
}

export const BronzeDonutChart: React.FC<ScoreBreakdownChartProps> = ({
  matchScore,
  acceptanceChance,
}) => {
  const circumference = 2 * Math.PI * 52; // ~326.73
  const atsShare = Math.round(matchScore * 0.52);
  const expShare = Math.round(acceptanceChance * 0.36);
  const gapShare = Math.max(0, 100 - atsShare - expShare);

  const seg1Len = (atsShare / 100) * circumference;
  const seg2Len = (expShare / 100) * circumference;
  const seg3Len = (gapShare / 100) * circumference;

  return (
    <div className="flex flex-col items-center justify-center p-4 rounded-xl bg-dark-800 border border-white/[0.06]">
      <div className="relative flex items-center justify-center w-[130px] h-[130px]">
        <svg className="w-full h-full -rotate-90" viewBox="0 0 140 140" aria-hidden="true">
          <circle
            cx="70"
            cy="70"
            r="52"
            fill="transparent"
            stroke="rgba(255,255,255,0.06)"
            strokeWidth="12"
          />
          <circle
            cx="70"
            cy="70"
            r="52"
            fill="transparent"
            stroke="#f97316"
            strokeWidth="12"
            strokeDasharray={`${seg1Len} ${circumference}`}
            strokeDashoffset="0"
            className="transition-[stroke-dasharray] duration-300 ease-[cubic-bezier(0.23,1,0.32,1)]"
          />
          <circle
            cx="70"
            cy="70"
            r="52"
            fill="transparent"
            stroke="#00c1ce"
            strokeWidth="12"
            strokeDasharray={`${seg2Len} ${circumference}`}
            strokeDashoffset={-seg1Len}
            className="transition-[stroke-dasharray,stroke-dashoffset] duration-300 ease-[cubic-bezier(0.23,1,0.32,1)]"
          />
          <circle
            cx="70"
            cy="70"
            r="52"
            fill="transparent"
            stroke="#3f3f46"
            strokeWidth="12"
            strokeDasharray={`${seg3Len} ${circumference}`}
            strokeDashoffset={-(seg1Len + seg2Len)}
            className="transition-[stroke-dasharray,stroke-dashoffset] duration-300 ease-[cubic-bezier(0.23,1,0.32,1)]"
          />
        </svg>
        <div className="absolute flex flex-col items-center justify-center text-center">
          <span className="text-xl font-semibold text-dark-50 tabular-nums">
            {atsShare + expShare}%
          </span>
          <span className="text-[11px] font-mono text-dark-300">Combined fit</span>
        </div>
      </div>

      <div className="mt-3 text-center">
        <div className="text-xs font-semibold text-dark-50">Signal weight</div>
        <div className="text-[11px] text-dark-300 font-mono tabular-nums mt-0.5">
          {atsShare}% skills · {expShare}% exp
        </div>
      </div>
    </div>
  );
};
