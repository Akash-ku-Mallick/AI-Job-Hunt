import React from 'react';
import { Heart, ChevronLeft, ChevronRight, FileText } from 'lucide-react';

export const BronzeActionCards: React.FC = () => {
  const cards = [
    {
      title: 'Target role matching',
      desc: 'Evaluate compatibility and ATS keyword alignment across enterprise job boards.',
      gradient: 'from-accent/20 to-accent/5',
      iconBg: 'bg-accent/20',
      borderColor: 'border-accent/15',
    },
    {
      title: 'Interview alert triggers',
      desc: 'Automatic IMAP listener alerts when recruiters send scheduling links or offers.',
      gradient: 'from-cyan/15 to-cyan/5',
      iconBg: 'bg-cyan/20',
      borderColor: 'border-cyan/15',
    },
    {
      title: 'Download tailored PDFs',
      desc: 'Export customized, print-ready PDFs and editable Word documents in one click.',
      gradient: 'from-accent/30 to-orange-900/30',
      iconBg: 'bg-accent/30',
      borderColor: 'border-accent/20',
    },
  ];

  return (
    <div className="grid grid-cols-1 md:grid-cols-3 gap-5 w-full my-8">
      {cards.map((c, i) => (
        <div
          key={i}
          className={`bg-gradient-to-br ${c.gradient} p-6 sm:p-7 rounded-3xl border ${c.borderColor} shadow-dark-md transition-all duration-300 hover:-translate-y-1 hover:shadow-glow-sm text-left flex flex-col justify-between backdrop-blur-sm`}
        >
          <div className={`w-9 h-9 rounded-xl flex items-center justify-center mb-6 ${c.iconBg}`}>
            <Heart className="w-4 h-4 text-dark-100" />
          </div>
          <div>
            <h3 className="text-base font-bold mb-2 tracking-tight text-dark-50">{c.title}</h3>
            <p className="text-xs text-dark-300 leading-relaxed font-normal">{c.desc}</p>
          </div>
        </div>
      ))}
    </div>
  );
};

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
    <div className="bg-dark-800 p-6 rounded-3xl border border-white/[0.06] shadow-dark-md text-left h-full">
      <div className="flex items-center justify-between mb-4">
        <button className="p-1 rounded-full text-dark-300 hover:bg-dark-700">
          <ChevronLeft className="w-4 h-4" />
        </button>
        <span className="text-xs font-bold font-mono text-dark-50 uppercase tracking-wider">July Active Applications</span>
        <button className="p-1 rounded-full text-dark-300 hover:bg-dark-700">
          <ChevronRight className="w-4 h-4" />
        </button>
      </div>

      <div className="grid grid-cols-7 gap-1 text-center mb-2">
        {days.map((day) => (
          <span key={day} className="text-[10px] font-bold text-dark-400 font-mono">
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
                  ? 'bg-accent text-white font-bold shadow-glow-sm'
                  : item.prev
                  ? 'text-dark-500'
                  : 'text-dark-200 hover:bg-dark-700'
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

export const GradientHandbookCard: React.FC = () => {
  return (
    <div className="relative overflow-hidden rounded-3xl p-6 text-left shadow-dark-lg flex flex-col justify-between min-h-[260px] bg-gradient-to-br from-accent via-orange-600 to-orange-900 text-white">
      <div className="absolute -top-10 -right-10 w-36 h-36 rounded-full bg-gradient-to-tr from-white/20 to-white/5 blur-md pointer-events-none" />
      <div className="absolute top-1/2 -left-8 w-24 h-24 rounded-full bg-gradient-to-br from-yellow-300/30 to-accent/20 blur-lg pointer-events-none" />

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
        <FileText className="w-4 h-4 text-yellow-200" />
        <span>Included in Repository /docs</span>
      </div>
    </div>
  );
};
