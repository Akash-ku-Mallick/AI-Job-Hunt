import React from 'react';

/**
 * Candidate Line-Art Illustration matching the reference design:
 * Candidate at desk with laptop, stacked books, and warm bronze geometric accents.
 */
export const CandidateStudyIllustration: React.FC<{ className?: string }> = ({
  className = 'w-full h-auto max-h-72',
}) => {
  return (
    <svg
      viewBox="0 0 360 300"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
    >
      {/* Background soft geometric accents */}
      <circle cx="50" cy="80" r="14" fill="#f4e2d7" />
      <circle cx="320" cy="180" r="10" fill="#eac5ae" />
      <rect x="290" y="50" width="24" height="24" rx="6" transform="rotate(25 290 50)" fill="#dfa886" opacity="0.5" />
      
      {/* Sparkle / Star shapes from image */}
      <path d="M45 230L48 240L58 243L48 246L45 256L42 246L32 243L42 240Z" fill="#512c15" />
      <path d="M310 120L312 127L319 129L312 131L310 138L308 131L301 129L308 127Z" fill="#512c15" />
      
      {/* Stacked Books underneath candidate */}
      <rect x="100" y="245" width="85" height="14" rx="3" fill="#dfa886" stroke="#28160b" strokeWidth="2.5" />
      <rect x="95" y="259" width="95" height="14" rx="3" fill="#f4e2d7" stroke="#28160b" strokeWidth="2.5" />
      <rect x="90" y="273" width="105" height="16" rx="3" fill="#c96e36" stroke="#28160b" strokeWidth="2.5" />
      
      {/* Candidate Figure */}
      {/* Lower Body / Crossed Legs in warm bronze */}
      <path
        d="M130 200 C 130 200, 165 200, 195 210 C 215 218, 225 240, 220 260 L 195 260 C 190 235, 175 225, 155 220 L 130 220 Z"
        fill="#dfa886"
        stroke="#28160b"
        strokeWidth="2.5"
        strokeLinejoin="round"
      />
      {/* Shoes */}
      <path d="M210 260 L240 260 C245 260, 248 265, 245 272 L215 272 Z" fill="#faf1eb" stroke="#28160b" strokeWidth="2.5" />

      {/* Torso / Warm Bronze Sweatshirt */}
      <path
        d="M110 145 C110 130, 130 120, 155 120 C180 120, 195 130, 195 145 L190 215 L120 215 Z"
        fill="#c96e36"
        stroke="#28160b"
        strokeWidth="2.5"
        strokeLinejoin="round"
      />
      
      {/* Arms & Hands typing */}
      <path
        d="M125 145 C125 165, 145 180, 175 175 L195 170"
        fill="none"
        stroke="#28160b"
        strokeWidth="3.5"
        strokeLinecap="round"
      />
      
      {/* Head / Hair */}
      <circle cx="145" cy="95" r="18" fill="#eac5ae" stroke="#28160b" strokeWidth="2.5" />
      {/* Hair details */}
      <path d="M130 90 C130 75, 155 75, 160 85 C162 78, 150 72, 135 78 Z" fill="#28160b" />
      {/* Glasses */}
      <rect x="145" y="90" width="12" height="8" rx="2" fill="none" stroke="#28160b" strokeWidth="2" />
      
      {/* Laptop & Workspace */}
      <path d="M165 190 L230 190 L220 145 L175 145 Z" fill="#28160b" stroke="#28160b" strokeWidth="2.5" />
      {/* Screen Graphic with wave/code */}
      <rect x="178" y="150" width="38" height="34" rx="2" fill="#faf1eb" />
      <path d="M184 165 Q192 155 200 168 T212 162" fill="none" stroke="#c96e36" strokeWidth="2" />
      {/* Laptop Base */}
      <path d="M155 190 L240 190 L235 196 L160 196 Z" fill="#d48b5e" stroke="#28160b" strokeWidth="2" />
      
      {/* Floating UI Elements / Sparkles */}
      <circle cx="260" cy="130" r="5" fill="#c96e36" />
      <rect x="250" y="80" width="40" height="30" rx="6" fill="#f4e2d7" stroke="#28160b" strokeWidth="2" />
      <line x1="256" y1="90" x2="284" y2="90" stroke="#794220" strokeWidth="2" strokeLinecap="round" />
      <line x1="256" y1="98" x2="274" y2="98" stroke="#dfa886" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
};

/**
 * Donut Chart SVG matching the 55% / 30% / 15% breakdown in the reference image.
 */
export const BronzeDonutChart: React.FC<{ total?: string }> = ({ total = '1.7K' }) => {
  return (
    <div className="relative flex items-center justify-center w-48 h-48 mx-auto">
      <svg className="w-full h-full transform -rotate-90" viewBox="0 0 160 160">
        {/* Arc 1: 55% (#c96e36 - Rich Terracotta) */}
        <circle
          cx="80"
          cy="80"
          r="56"
          fill="transparent"
          stroke="#c96e36"
          strokeWidth="22"
          strokeDasharray="351.8"
          strokeDashoffset="158.3" // 55% of 351.8 = 193.5 -> offset = 351.8 - 193.5 = 158.3
        />
        {/* Arc 2: 30% (#dfa886 - Medium Bronze) */}
        <circle
          cx="80"
          cy="80"
          r="56"
          fill="transparent"
          stroke="#dfa886"
          strokeWidth="22"
          strokeDasharray="351.8"
          strokeDashoffset="246.2" // 30% = 105.5 -> rotated
          transform="rotate(198 80 80)"
        />
        {/* Arc 3: 15% (#eac5ae - Soft Cream Bronze) */}
        <circle
          cx="80"
          cy="80"
          r="56"
          fill="transparent"
          stroke="#eac5ae"
          strokeWidth="22"
          strokeDasharray="351.8"
          strokeDashoffset="299" // 15% = 52.8 -> rotated
          transform="rotate(306 80 80)"
        />
      </svg>
      {/* Center Label */}
      <div className="absolute flex flex-col items-center justify-center text-center">
        <span className="text-[10px] font-mono text-[#794220] uppercase tracking-wider">Total Evaluated</span>
        <span className="text-2xl font-black text-[#28160b] tracking-tight">{total}</span>
      </div>
    </div>
  );
};
