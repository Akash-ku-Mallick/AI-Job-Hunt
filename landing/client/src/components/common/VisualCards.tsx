import React from 'react';
import { Heart, ChevronLeft, ChevronRight, FileText } from 'lucide-react';

/**
 * Trio of Bronze Action Cards matching the top cards in the user's reference image.
 */
export const BronzeActionCards: React.FC = () => {
  const cards = [
    {
      title: 'Target role matching',
      desc: 'Evaluate compatibility and ATS keyword alignment across enterprise job boards.',
      bg: 'bg-[#dfa886]',
      iconBg: 'bg-[#faf1eb]/60',
      textColor: 'text-[#28160b]',
    },
    {
      title: 'Interview alert triggers',
      desc: 'Automatic IMAP listener alerts when recruiters send scheduling links or offers.',
      bg: 'bg-[#d48b5e]',
      iconBg: 'bg-[#faf1eb]/50',
      textColor: 'text-[#faf1eb]',
    },
    {
      title: 'Download tailored PDFs',
      desc: 'Export customized, print-ready PDFs and editable Word documents in one click.',
      bg: 'bg-[#c96e36]',
      iconBg: 'bg-[#794220]/40',
      textColor: 'text-[#faf1eb]',
    },
  ];

  return (
    <div className="grid grid-cols-1 md:grid-cols-3 gap-5 w-full my-8">
      {cards.map((c, i) => (
        <div
          key={i}
          className={`${c.bg} ${c.textColor} p-6 sm:p-7 rounded-3xl shadow-bronze-md transition-all duration-300 hover:-translate-y-1 hover:shadow-bronze-lg text-left flex flex-col justify-between`}
        >
          <div className="w-9 h-9 rounded-xl flex items-center justify-center mb-6 bg-black/10">
            <Heart className="w-4 h-4 text-current" />
          </div>
          <div>
            <h3 className="text-base font-bold mb-2 tracking-tight">{c.title}</h3>
            <p className="text-xs opacity-90 leading-relaxed font-normal">{c.desc}</p>
          </div>
        </div>
      ))}
    </div>
  );
};

/**
 * Activity Calendar Widget matching the July calendar with circular bronze badges.
 */
export const ActivityCalendarWidget: React.FC = () => {
  const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const dates = [
    { d: 25, prev: true }, { d: 26, prev: true }, { d: 27, prev: true }, { d: 28, prev: true }, { d: 29, prev: true }, { d: 30, prev: true }, { d: 1 },
    { d: 2 }, { d: 3 }, { d: 4 }, { d: 5, active: true }, { d: 6 }, { d: 7 }, { d: 8 },
    { d: 9 }, { d: 10 }, { d: 11, active: true }, { d: 12 }, { d: 13 }, { d: 14 }, { d: 15 },
    { d: 16 }, { d: 17, active: true }, { d: 18 }, { d: 19 }, { d: 20 }, { d: 21 }, { d: 22 },
    { d: 23 }, { d: 24 }, { d: 25 }, { d: 26, active: true }, { d: 27 }, { d: 28 }, { d: 29, active: true },
  ];

  return (
    <div className="bg-[#faf1eb] p-6 rounded-3xl border border-[#eac5ae] shadow-bronze-md text-left">
      <div className="flex items-center justify-between mb-4">
        <button className="p-1 rounded-full text-[#794220] hover:bg-[#f4e2d7]">
          <ChevronLeft className="w-4 h-4" />
        </button>
        <span className="text-xs font-bold font-mono text-[#28160b] uppercase tracking-wider">July Active Applications</span>
        <button className="p-1 rounded-full text-[#794220] hover:bg-[#f4e2d7]">
          <ChevronRight className="w-4 h-4" />
        </button>
      </div>

      <div className="grid grid-cols-7 gap-1 text-center mb-2">
        {days.map((day) => (
          <span key={day} className="text-[10px] font-bold text-[#794220] font-mono">
            {day}
          </span>
        ))}
      </div>

      <div className="grid grid-cols-7 gap-1 text-center">
        {dates.map((item, idx) => (
          <div key={idx} className="flex items-center justify-center p-1">
            <span
              className={`w-7 h-7 text-[11px] rounded-lg flex items-center justify-center font-mono ${
                item.active
                  ? 'bg-[#c96e36] text-white font-bold shadow-sm'
                  : item.prev
                  ? 'text-[#dfa886]/40'
                  : 'text-[#512c15] hover:bg-[#f4e2d7]'
              }`}
            >
              {item.d}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
};

/**
 * 3D Gradient Handbook Card matching the reference artwork.
 */
export const GradientHandbookCard: React.FC = () => {
  return (
    <div className="relative overflow-hidden rounded-3xl p-6 text-left shadow-bronze-md flex flex-col justify-between min-h-[260px] bg-gradient-to-br from-[#dfa886] via-[#d48b5e] to-[#a1582b] text-white">
      {/* Decorative floating sphere gradients */}
      <div className="absolute -top-10 -right-10 w-36 h-36 rounded-full bg-gradient-to-tr from-[#faf1eb] to-[#f4e2d7] opacity-60 blur-md pointer-events-none" />
      <div className="absolute top-1/2 -left-8 w-24 h-24 rounded-full bg-gradient-to-br from-[#FFFD8F] to-[#c96e36] opacity-40 blur-lg pointer-events-none" />

      <div className="relative z-10 flex items-center gap-2">
        <span className="px-2.5 py-0.5 rounded-full text-[10px] font-mono uppercase tracking-wider bg-black/20 text-white border border-white/20">
          PAGE 22 OF 197
        </span>
      </div>

      <div className="relative z-10 my-4">
        <h3 className="text-2xl font-black tracking-tight leading-tight mb-2">
          Autonomous Agent Operations Handbook
        </h3>
        <p className="text-xs opacity-90 leading-relaxed font-normal">
          Architectural principles for zero-hallucination CV tailoring, headless session automation, and ATS parsing.
        </p>
      </div>

      <div className="relative z-10 flex items-center gap-2 text-xs font-mono">
        <FileText className="w-4 h-4 text-[#FFFD8F]" />
        <span>Included in Repository /docs</span>
      </div>
    </div>
  );
};
