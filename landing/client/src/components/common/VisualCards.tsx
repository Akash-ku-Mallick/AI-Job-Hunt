import React, { useState } from 'react';
import { ChevronLeft, ChevronRight, FileText } from 'lucide-react';

interface MonthSchedule {
  label: string;
  days: { d: number; prev?: boolean; active?: boolean }[];
}

const SAMPLE_MONTHS: MonthSchedule[] = [
  {
    label: 'June outreach cadence',
    days: [
      { d: 28, prev: true }, { d: 29, prev: true }, { d: 30, prev: true }, { d: 31, prev: true }, { d: 1 }, { d: 2 }, { d: 3, active: true },
      { d: 4 }, { d: 5 }, { d: 6, active: true }, { d: 7 }, { d: 8 }, { d: 9 }, { d: 10 },
      { d: 11 }, { d: 12, active: true }, { d: 13 }, { d: 14 }, { d: 15 }, { d: 16 }, { d: 17 },
      { d: 18 }, { d: 19 }, { d: 20, active: true }, { d: 21 }, { d: 22 }, { d: 23 }, { d: 24 },
      { d: 25 }, { d: 26 }, { d: 27, active: true }, { d: 28 }, { d: 29 }, { d: 30 }, { d: 1, prev: true },
    ],
  },
  {
    label: 'July outreach cadence',
    days: [
      { d: 25, prev: true }, { d: 26, prev: true }, { d: 27, prev: true }, { d: 28, prev: true }, { d: 29, prev: true }, { d: 30, prev: true }, { d: 1 },
      { d: 2 }, { d: 3 }, { d: 4 }, { d: 5, active: true }, { d: 6 }, { d: 7 }, { d: 8 },
      { d: 9 }, { d: 10 }, { d: 11, active: true }, { d: 12 }, { d: 13 }, { d: 14 }, { d: 15 },
      { d: 16 }, { d: 17, active: true }, { d: 18 }, { d: 19 }, { d: 20 }, { d: 21 }, { d: 22 },
      { d: 23 }, { d: 24 }, { d: 25 }, { d: 26, active: true }, { d: 27 }, { d: 28 }, { d: 29, active: true },
    ],
  },
  {
    label: 'August outreach cadence',
    days: [
      { d: 30, prev: true }, { d: 31, prev: true }, { d: 1 }, { d: 2, active: true }, { d: 3 }, { d: 4 }, { d: 5 },
      { d: 6 }, { d: 7, active: true }, { d: 8 }, { d: 9 }, { d: 10 }, { d: 11 }, { d: 12 },
      { d: 13 }, { d: 14 }, { d: 15 }, { d: 16, active: true }, { d: 17 }, { d: 18 }, { d: 19 },
      { d: 20 }, { d: 21 }, { d: 22, active: true }, { d: 23 }, { d: 24 }, { d: 25 }, { d: 26 },
      { d: 27 }, { d: 28, active: true }, { d: 29 }, { d: 30 }, { d: 31 }, { d: 1, prev: true }, { d: 2, prev: true },
    ],
  },
];

export const ActivityCalendarWidget: React.FC = () => {
  const [monthIdx, setMonthIdx] = useState(1);
  const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const currentMonth = SAMPLE_MONTHS[monthIdx];

  return (
    <div className="bg-[#111114] p-6 rounded-xl border border-white/[0.08] shadow-dark-sm text-left h-full flex flex-col justify-between">
      <div className="flex items-center justify-between gap-2 mb-4">
        <button
          type="button"
          onClick={() => setMonthIdx((i) => (i - 1 + SAMPLE_MONTHS.length) % SAMPLE_MONTHS.length)}
          aria-label="Previous month"
          className="ui-btn w-9 h-9 rounded-lg border border-white/[0.08] bg-dark-800 hover:bg-dark-700 text-dark-200 hover:text-dark-50 inline-flex items-center justify-center cursor-pointer"
        >
          <ChevronLeft className="w-4 h-4" strokeWidth={1.75} />
        </button>
        <span className="text-xs font-medium font-mono text-dark-50">
          {currentMonth.label}
        </span>
        <button
          type="button"
          onClick={() => setMonthIdx((i) => (i + 1) % SAMPLE_MONTHS.length)}
          aria-label="Next month"
          className="ui-btn w-9 h-9 rounded-lg border border-white/[0.08] bg-dark-800 hover:bg-dark-700 text-dark-200 hover:text-dark-50 inline-flex items-center justify-center cursor-pointer"
        >
          <ChevronRight className="w-4 h-4" strokeWidth={1.75} />
        </button>
      </div>

      <div>
        <div className="grid grid-cols-7 gap-1 text-center mb-2">
          {days.map((day) => (
            <span key={day} className="text-[11px] font-medium text-dark-300 font-mono">
              {day}
            </span>
          ))}
        </div>

        <div className="grid grid-cols-7 gap-1 text-center">
          {currentMonth.days.map((item, idx) => (
            <div key={idx} className="flex items-center justify-center py-0.5">
              <span
                className={`w-7 h-7 text-xs rounded-md flex items-center justify-center font-mono tabular-nums ${
                  item.active
                    ? 'bg-accent text-white font-semibold'
                    : item.prev
                      ? 'text-dark-400'
                      : 'text-dark-200'
                }`}
              >
                {item.d}
              </span>
            </div>
          ))}
        </div>
      </div>

      <div className="mt-4 pt-3 border-t border-white/[0.06] flex items-center justify-between text-xs font-mono text-dark-300">
        <span>Scheduled follow-up windows</span>
        <span className="inline-flex items-center gap-1.5 text-dark-200">
          <span className="w-2 h-2 rounded-sm bg-accent" aria-hidden="true" />
          <span>Active batch</span>
        </span>
      </div>
    </div>
  );
};

export const GradientHandbookCard: React.FC = () => {
  return (
    <div className="rounded-xl p-6 sm:p-8 text-left bg-[#111114] border border-white/[0.08] shadow-dark-sm flex flex-col justify-between h-full">
      <div className="flex items-center justify-between gap-2">
        <span className="px-2.5 py-1 rounded-md text-xs font-mono bg-accent/10 text-accent-light border border-accent/20">
          Architecture reference
        </span>
        <span className="text-xs font-mono text-dark-300">Repository /docs</span>
      </div>

      <div className="my-6 space-y-3">
        <h3 className="text-xl sm:text-2xl font-semibold tracking-tight leading-snug text-dark-50">
          Autonomous Agent Operations Handbook
        </h3>
        <p className="text-sm text-dark-200 leading-relaxed max-w-xl font-normal">
          Covers zero-hallucination CV tailoring prompts, multi-provider AI failover queues across Groq, OpenRouter and Ollama, self-contained HTML run reports, and privacy-scoped Message-ID IMAP tracking.
        </p>
      </div>

      <div className="pt-4 border-t border-white/[0.06] flex flex-wrap items-center justify-between gap-3 text-xs font-mono text-dark-200">
        <div className="inline-flex items-center gap-2">
          <FileText className="w-4 h-4 text-accent" strokeWidth={1.75} />
          <span>Included in repository documentation</span>
        </div>
        <a
          href="https://github.com/Akash-ku-Mallick/AI-Job-Hunt"
          target="_blank"
          rel="noopener noreferrer"
          className="text-accent-light hover:underline"
        >
          Read on GitHub
        </a>
      </div>
    </div>
  );
};
