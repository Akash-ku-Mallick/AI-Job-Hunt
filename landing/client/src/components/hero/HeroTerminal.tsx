import React, { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { Terminal, RefreshCw, CheckCircle, FileText, Check, Copy } from 'lucide-react';

export const HeroTerminal: React.FC = () => {
  const { t } = useTranslation();
  const [copied, setCopied] = useState(false);
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(() =>
    typeof window !== 'undefined'
      ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
      : false
  );

  const steps = [
    { text: t('terminal.step1', 'Parsing master resume: my_resume.pdf'), icon: FileText, tag: 'Parser' },
    { text: t('terminal.step2', 'Scraped 12 roles across 6 boards + LinkedIn intent HR signals'), icon: CheckCircle, tag: 'Scraper' },
    { text: t('terminal.step3', "AI Engine Queue (OpenRouter / Groq): Scoring 'Fullstack Engineer'"), icon: Terminal, tag: 'AI queue' },
    { text: t('terminal.step4', 'Match Score: 94% | Probability: 88% | ATS & Subject Variants Ready'), icon: CheckCircle, tag: 'LLM' },
    { text: t('terminal.step5', 'Compiled tailored_cv.pdf & .docx + queued 3-step cold outreach'), icon: FileText, tag: 'Compiler' },
    { text: t('terminal.step6', 'Published HTML report, Quick Tunnel & synced Message-ID watcher'), icon: CheckCircle, tag: 'Reporter' },
  ];

  const [activeStep, setActiveStep] = useState(() =>
    prefersReducedMotion ? steps.length - 1 : 0
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = (e: MediaQueryListEvent) => {
      setPrefersReducedMotion(e.matches);
      if (e.matches) setActiveStep(steps.length - 1);
    };
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, [steps.length]);

  useEffect(() => {
    if (prefersReducedMotion || activeStep >= steps.length - 1) return;
    const timer = window.setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      setActiveStep((prev) => (prev < steps.length - 1 ? prev + 1 : prev));
    }, 1100);
    return () => window.clearInterval(timer);
  }, [activeStep, prefersReducedMotion, steps.length]);

  const handleRestart = () => {
    setActiveStep(prefersReducedMotion ? steps.length - 1 : 0);
  };

  const handleCopyCmd = () => {
    navigator.clipboard?.writeText(
      'git clone https://github.com/Akash-ku-Mallick/AI-Job-Hunt.git && python main.py'
    );
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="w-full h-full rounded-2xl bg-dark-950 border border-white/[0.08] shadow-dark-md overflow-hidden text-left font-mono flex flex-col">
      {/* Terminal Titlebar */}
      <div className="flex items-center justify-between px-4 sm:px-5 py-3 bg-dark-900 border-b border-white/[0.06]">
        <div className="flex items-center gap-2 min-w-0">
          <div className="flex items-center gap-1.5" aria-hidden="true">
            <span className="w-2.5 h-2.5 rounded-full bg-dark-500" />
            <span className="w-2.5 h-2.5 rounded-full bg-dark-500" />
            <span className="w-2.5 h-2.5 rounded-full bg-dark-500" />
          </div>
          <span className="ml-2 text-xs text-dark-200 font-medium flex items-center gap-1.5 truncate">
            <Terminal className="w-3.5 h-3.5 text-accent shrink-0" strokeWidth={1.75} />
            <span className="truncate">{t('terminal.title', 'ai-job-agent-runtime')}</span>
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleCopyCmd}
            className="ui-btn px-2.5 py-1 min-h-[32px] rounded-md text-xs text-dark-200 hover:text-dark-50 bg-dark-800 hover:bg-dark-700 border border-white/[0.08] inline-flex items-center gap-1.5 cursor-pointer"
          >
            {copied ? (
              <Check className="w-3.5 h-3.5 text-emerald-400" strokeWidth={2} />
            ) : (
              <Copy className="w-3.5 h-3.5" strokeWidth={1.75} />
            )}
            <span>{copied ? 'Copied' : 'Copy run command'}</span>
          </button>
          <button
            type="button"
            onClick={handleRestart}
            aria-label="Replay terminal run"
            className="ui-btn inline-flex items-center justify-center w-8 h-8 rounded-md bg-dark-800 hover:bg-dark-700 border border-white/[0.08] text-dark-300 hover:text-dark-50 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" strokeWidth={1.75} />
          </button>
        </div>
      </div>

      {/* Terminal Output */}
      <div className="p-5 sm:p-6 space-y-3 flex-1 min-h-[250px] text-xs">
        <div className="text-dark-300">
          $ python main.py --profile profile_config.json --headless
        </div>

        {steps.map((step, idx) => {
          if (idx > activeStep) return null;
          const isCurrent = idx === activeStep;
          return (
            <div
              key={step.tag}
              className={`flex items-start gap-3 ${
                isCurrent ? 'text-dark-50' : 'text-dark-200'
              }`}
            >
              <span className="text-dark-300 tabular-nums select-none">[{idx + 1}]</span>
              <span className="px-2 py-0.5 rounded text-[11px] bg-accent/10 text-accent-light border border-accent/20 shrink-0">
                {step.tag}
              </span>
              <span className="flex-1 leading-relaxed">{step.text}</span>
            </div>
          );
        })}

        {activeStep < steps.length - 1 ? (
          <div className="flex items-center gap-2 text-accent-light pt-1">
            <span className="inline-block w-2 h-3.5 bg-accent" aria-hidden="true" />
            <span className="text-xs">Running pipeline step {activeStep + 2} of {steps.length}</span>
          </div>
        ) : (
          <div className="pt-2 text-xs text-emerald-400 flex items-center gap-2 font-medium">
            <CheckCircle className="w-4 h-4 shrink-0" strokeWidth={1.75} />
            <span>Pipeline completed · HTML report published and IMAP watcher active</span>
          </div>
        )}
      </div>
    </div>
  );
};

export default HeroTerminal;
