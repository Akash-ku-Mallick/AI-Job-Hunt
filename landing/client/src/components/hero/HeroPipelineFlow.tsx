import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  FileText,
  Cpu,
  FileCheck2,
  MailCheck,
  BellRing,
  Play,
  Pause,
  Check,
  ArrowRight,
  LucideIcon,
} from 'lucide-react';

interface TelemetryRow {
  label: string;
  value: string;
  status: string;
}

interface FlowStage {
  id: string;
  step: string;
  label: string;
  sublabel: string;
  badge: string;
  headline: string;
  detail: string;
  metric: string;
  icon: LucideIcon;
  telemetry: TelemetryRow[];
}

const FLOW_STAGES: FlowStage[] = [
  {
    id: 'ingest',
    step: '01',
    label: 'Ingest & scrape',
    sublabel: '6 boards + intent',
    badge: 'pypdf + SmartLists',
    headline: 'Master CV parsed once, matched across 6 job boards and LinkedIn HR signals',
    detail: 'Extracts verifiable skills via pypdf while scraping fresh listings and hiring-intent leads.',
    metric: '1.4s parse',
    icon: FileText,
    telemetry: [
      { label: 'Master CV parser', value: '38 verified facts extracted', status: 'Ready' },
      { label: '6-board scrapers', value: 'LinkedIn, Indeed, Hirist, Naukri, Wellfound, Greenhouse', status: '38 roles' },
      { label: 'LinkedIn SmartLists', value: 'Hiring managers & active HR leads', status: '14 hot' },
    ],
  },
  {
    id: 'queue',
    step: '02',
    label: 'AI engine queue',
    sublabel: 'Groq → OpenRouter',
    badge: '429 failover',
    headline: 'Single sidebar queue routes Groq, OpenRouter and Ollama automatically',
    detail: 'When primary Groq hits rate limits, requests fail over to OpenRouter or local Ollama.',
    metric: '500 tps',
    icon: Cpu,
    telemetry: [
      { label: 'Primary engine', value: 'openai/gpt-oss-120b (Groq)', status: 'Active' },
      { label: 'Fallback #1', value: 'openai/gpt-4o-mini (OpenRouter)', status: 'Standby' },
      { label: 'Credits & ledger', value: 'OpenRouter balance + 30d usage log', status: '$0.0042' },
    ],
  },
  {
    id: 'tailor',
    step: '03',
    label: 'Tailor & compile',
    sublabel: 'PDF & DOCX + email',
    badge: '0% hallucination',
    headline: 'Reorders factual achievements for ATS fit and scores email subject variants',
    detail: 'Generates print-ready PDF, editable Word documents, and role-tailored outreach subjects.',
    metric: '94% ATS',
    icon: FileCheck2,
    telemetry: [
      { label: 'Factual alignment', value: 'Zero invented credentials or dates', status: 'Verified' },
      { label: 'Dual output build', value: 'tailored_cv.pdf + tailored_cv.docx', status: 'Compiled' },
      { label: 'Subject generator', value: '3 role-tailored subject variants scored', status: 'Top 1' },
    ],
  },
  {
    id: 'watch',
    step: '04',
    label: 'Outreach & watch',
    sublabel: 'Message-ID IMAP',
    badge: 'Privacy-scoped',
    headline: 'Multi-step sequences paired with Message-ID-scoped IMAP reply tracking',
    detail: 'Tracks only verified outbound email threads, scores recruiter intent (0–100), and catches bounces.',
    metric: '88/100 fit',
    icon: MailCheck,
    telemetry: [
      { label: 'Sequence engine', value: 'Step 1/3 scheduled with jitter window', status: 'Queued' },
      { label: 'Message-ID filter', value: 'Ignores unrelated personal inbox mail', status: 'Scoped' },
      { label: 'Bounce & reply AI', value: 'Detects interview invites & silent drops', status: '+2 replies' },
    ],
  },
  {
    id: 'notify',
    step: '05',
    label: 'Report & push',
    sublabel: 'Tunnel + FCM push',
    badge: 'Live dashboard',
    headline: 'Static HTML run reports published on Quick Tunnel with FCM and Telegram alerts',
    detail: 'Every finished scraper, automation, or campaign ships a self-contained dashboard link.',
    metric: '<1s push',
    icon: BellRing,
    telemetry: [
      { label: 'HTML run report', value: 'reports/pipeline_summary.html', status: '127.0.0.1' },
      { label: 'Cloudflare Tunnel', value: 'Token-guarded temporary HTTPS URL', status: 'Online' },
      { label: 'FCM & Telegram', value: 'Desktop/mobile Web Push + inline actions', status: 'Delivered' },
    ],
  },
];

export const HeroPipelineFlow: React.FC = () => {
  const [activeIdx, setActiveIdx] = useState(0);
  const [direction, setDirection] = useState<'forward' | 'backward'>('forward');
  const [isPlaying, setIsPlaying] = useState(true);
  const [isInteracting, setIsInteracting] = useState(false);
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(() =>
    typeof window !== 'undefined'
      ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
      : false
  );
  const prevIdxRef = useRef(0);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = (e: MediaQueryListEvent) => setPrefersReducedMotion(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  const selectStage = useCallback((nextIdx: number, pauseAuto = false) => {
    setDirection(nextIdx >= prevIdxRef.current ? 'forward' : 'backward');
    prevIdxRef.current = nextIdx;
    setActiveIdx(nextIdx);
    if (pauseAuto) setIsPlaying(false);
  }, []);

  useEffect(() => {
    if (!isPlaying || isInteracting || prefersReducedMotion) return;

    const timer = window.setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      setActiveIdx((prev) => {
        const next = (prev + 1) % FLOW_STAGES.length;
        setDirection(next >= prev ? 'forward' : 'backward');
        prevIdxRef.current = next;
        return next;
      });
    }, 3000);

    return () => window.clearInterval(timer);
  }, [isPlaying, isInteracting, prefersReducedMotion]);

  const activeStage = FLOW_STAGES[activeIdx];
  const ActiveIcon = activeStage.icon;

  const leftClip = activeIdx * 20;
  const rightClip = (FLOW_STAGES.length - 1 - activeIdx) * 20;
  const clipStyle: React.CSSProperties = {
    clipPath: `inset(0% ${rightClip}% 0% ${leftClip}% round 10px)`,
  };

  return (
    <div
      className="w-full my-6 rounded-2xl bg-dark-950 border border-white/[0.08] p-4 sm:p-6 shadow-dark-lg text-left"
      onMouseEnter={() => setIsInteracting(true)}
      onMouseLeave={() => setIsInteracting(false)}
      onFocus={() => setIsInteracting(true)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
          setIsInteracting(false);
        }
      }}
    >
      {/* Top Status & Playback Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 mb-4 border-b border-white/[0.07]">
        <div className="flex items-center gap-2.5 text-xs font-mono">
          <span className="inline-flex h-2 w-2 rounded-full bg-accent" aria-hidden="true" />
          <span className="font-semibold text-dark-50">Pipeline execution flow</span>
          <span className="text-dark-400" aria-hidden="true">·</span>
          <span className="tabular-nums text-dark-300">
            Stage {activeIdx + 1} / {FLOW_STAGES.length}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <span className="text-xs font-mono tabular-nums px-2.5 py-1 rounded-md bg-dark-800 border border-white/[0.08] text-accent-light">
            {activeStage.metric}
          </span>
          <button
            type="button"
            onClick={() => setIsPlaying((p) => !p)}
            aria-label={isPlaying ? 'Pause pipeline walkthrough' : 'Play pipeline walkthrough'}
            className="ui-btn inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[34px] rounded-lg bg-dark-800 hover:bg-dark-700 border border-white/[0.08] text-xs font-mono text-dark-200 hover:text-dark-50 cursor-pointer"
          >
            {isPlaying ? (
              <Pause className="w-3.5 h-3.5" strokeWidth={1.75} />
            ) : (
              <Play className="w-3.5 h-3.5" strokeWidth={1.75} />
            )}
            <span>{isPlaying ? 'Pause' : 'Play'}</span>
          </button>
        </div>
      </div>

      {/* Stage Rail: Dual-layer clip-path highlight on lg+, responsive tactile cards below */}
      <div className="relative">
        {/* Base Layer */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2 lg:gap-0">
          {FLOW_STAGES.map((stage, idx) => {
            const Icon = stage.icon;
            const isActive = idx === activeIdx;
            const isCompleted = idx < activeIdx;

            return (
              <button
                key={stage.id}
                type="button"
                onClick={() => selectStage(idx, true)}
                aria-pressed={isActive}
                className={`ui-tab relative w-full min-h-[44px] text-left p-3 rounded-[10px] border cursor-pointer flex items-center lg:flex-col lg:items-start gap-3 lg:gap-2 ${
                  isActive
                    ? 'bg-dark-800 lg:bg-transparent border-accent/50 lg:border-transparent'
                    : 'bg-dark-900/70 lg:bg-transparent border-white/[0.07] lg:border-transparent hover:bg-white/[0.03]'
                }`}
              >
                <div className="flex items-center justify-between lg:w-full gap-2 shrink-0">
                  <span
                    className={`w-8 h-8 rounded-lg border flex items-center justify-center transition-colors duration-150 ${
                      isActive
                        ? 'bg-accent/15 border-accent/40 text-accent lg:bg-dark-800 lg:border-white/[0.08] lg:text-dark-300'
                        : isCompleted
                          ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-400'
                          : 'bg-dark-800 border-white/[0.08] text-dark-300'
                    }`}
                  >
                    {isCompleted ? (
                      <Check className="w-4 h-4" strokeWidth={2} />
                    ) : (
                      <Icon className="w-4 h-4" strokeWidth={1.75} />
                    )}
                  </span>
                  <span className="hidden lg:inline text-xs font-mono tabular-nums text-dark-300">
                    {stage.step}
                  </span>
                </div>

                <div className="min-w-0 flex-1">
                  <div className="text-xs font-semibold text-dark-100 truncate">
                    {stage.label}
                  </div>
                  <div className="text-[11px] font-mono text-dark-300 truncate mt-0.5">
                    {stage.sublabel}
                  </div>
                </div>
              </button>
            );
          })}
        </div>

        {/* Desktop Clipped Active Overlay + Sliding 4-Sided Ring */}
        <div
          aria-hidden="true"
          style={clipStyle}
          className="pipeline-clip-overlay hidden lg:grid grid-cols-5 pointer-events-none absolute inset-0 rounded-[10px] bg-dark-800"
        >
          {FLOW_STAGES.map((stage) => {
            const Icon = stage.icon;
            return (
              <div key={stage.id} className="p-3 flex flex-col items-start gap-2">
                <div className="flex items-center justify-between w-full gap-2">
                  <span className="w-8 h-8 rounded-lg bg-accent/15 border border-accent/40 text-accent flex items-center justify-center">
                    <Icon className="w-4 h-4" strokeWidth={1.75} />
                  </span>
                  <span className="text-xs font-mono tabular-nums text-accent-light">
                    {stage.step}
                  </span>
                </div>
                <div className="min-w-0 w-full">
                  <div className="text-xs font-semibold text-dark-50 truncate">
                    {stage.label}
                  </div>
                  <div className="text-[11px] font-mono text-accent-light truncate mt-0.5">
                    {stage.sublabel}
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        <div
          aria-hidden="true"
          style={{ transform: `translateX(${activeIdx * 100}%)` }}
          className="pipeline-slide-ring hidden lg:block pointer-events-none absolute top-0 bottom-0 left-0 w-1/5 rounded-[10px] border border-accent/60 shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]"
        />
      </div>

      {/* Continuous GPU Progress Track */}
      <div className="relative h-1 w-full bg-white/[0.06] rounded-full overflow-hidden my-4">
        <div
          className="pipeline-slide-ring h-full w-full rounded-full bg-accent origin-left"
          style={{
            transform: `scaleX(${(activeIdx + 1) / FLOW_STAGES.length})`,
          }}
        />
      </div>

      {/* Single-Layer Direction-Aware Stage Detail Canvas */}
      <div
        key={activeStage.id}
        className={`grid grid-cols-1 lg:grid-cols-12 gap-4 pt-1 ${
          direction === 'forward' ? 'pipeline-stage-forward' : 'pipeline-stage-backward'
        }`}
      >
        {/* Lead Stage Summary */}
        <div className="lg:col-span-5 rounded-xl bg-dark-900 border border-white/[0.07] p-4 flex flex-col justify-between gap-4">
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-mono text-accent-light">
                <ActiveIcon className="w-3.5 h-3.5" strokeWidth={1.75} />
                <span>{activeStage.badge}</span>
              </span>
              <span className="text-xs font-mono tabular-nums text-dark-300">
                Step {activeStage.step}
              </span>
            </div>
            <h2 className="text-sm font-semibold text-dark-50 leading-snug">
              {activeStage.headline}
            </h2>
            <p className="text-xs text-dark-200 leading-relaxed">
              {activeStage.detail}
            </p>
          </div>

          <div className="flex items-center justify-between pt-3 border-t border-white/[0.06]">
            <span className="text-xs font-mono text-dark-300">
              Select any stage above
            </span>
            <button
              type="button"
              onClick={() => selectStage((activeIdx + 1) % FLOW_STAGES.length, true)}
              className="ui-btn inline-flex items-center gap-1.5 px-2.5 py-1.5 min-h-[32px] rounded-md bg-dark-800 hover:bg-dark-700 border border-white/[0.08] text-xs font-mono text-dark-100 hover:text-dark-50 cursor-pointer"
            >
              <span>Next stage</span>
              <ArrowRight className="w-3.5 h-3.5" strokeWidth={1.75} />
            </button>
          </div>
        </div>

        {/* Telemetry Rows (single entrance with parent; no nested double stagger) */}
        <div className="lg:col-span-7 space-y-2">
          {activeStage.telemetry.map((row) => (
            <div
              key={`${activeStage.id}-${row.label}`}
              className="flex items-center justify-between gap-3 px-4 py-3 rounded-xl bg-dark-900 border border-white/[0.07]"
            >
              <div className="min-w-0">
                <div className="text-xs font-mono text-dark-300">
                  {row.label}
                </div>
                <div className="text-xs font-medium text-dark-100 truncate mt-0.5">
                  {row.value}
                </div>
              </div>
              <span className="shrink-0 text-xs font-mono tabular-nums px-2.5 py-1 rounded-md bg-accent/10 text-accent-light border border-accent/20">
                {row.status}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

export default HeroPipelineFlow;
