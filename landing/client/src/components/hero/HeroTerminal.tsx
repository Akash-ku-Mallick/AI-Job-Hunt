import React, { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { Terminal, RefreshCw, CheckCircle, FileText, Check } from 'lucide-react';

export const HeroTerminal: React.FC = () => {
  const { t } = useTranslation();
  const [activeStep, setActiveStep] = useState(0);
  const [copied, setCopied] = useState(false);

  const steps = [
    { text: t('terminal.step1', 'Parsing master resume: my_resume.pdf...'), icon: FileText, tag: 'PARSER' },
    { text: t('terminal.step2', 'Found 12 matching tech jobs on LinkedIn/Indeed'), icon: CheckCircle, tag: 'SCRAPER' },
    { text: t('terminal.step3', "Groq LLM: Evaluating match score for 'Fullstack Engineer'..."), icon: Terminal, tag: 'EVALUATOR' },
    { text: t('terminal.step4', 'Match Score: 94% | Probability: 88% | ATS Optimized'), icon: CheckCircle, tag: 'LLM' },
    { text: t('terminal.step5', 'Compiling tailored_cv.pdf & tailored_cv.docx...'), icon: FileText, tag: 'COMPILER' },
    { text: t('terminal.step6', 'Logged to Google Sheets & MongoDB. Standby for recruiter emails.'), icon: CheckCircle, tag: 'WATCHER' },
  ];

  useEffect(() => {
    const timer = setInterval(() => {
      setActiveStep((prev) => (prev < steps.length - 1 ? prev + 1 : prev));
    }, 1200);
    return () => clearInterval(timer);
  }, [steps.length]);

  const handleRestart = () => {
    setActiveStep(0);
  };

  const handleCopyCmd = () => {
    navigator.clipboard.writeText('git clone https://github.com/Akash-ku-Mallick/AI-Job-Hunt.git && python main.py');
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="w-full max-w-4xl mx-auto rounded-3xl bg-dark-950 border border-white/[0.06] shadow-dark-lg overflow-hidden text-left font-mono">
      {/* Terminal Titlebar */}
      <div className="flex items-center justify-between px-5 py-3.5 bg-dark-900 border-b border-white/[0.04]">
        <div className="flex items-center gap-2">
          <div className="w-3 h-3 rounded-full bg-red-500/80" />
          <div className="w-3 h-3 rounded-full bg-yellow-500/80" />
          <div className="w-3 h-3 rounded-full bg-green-500/80" />
          <span className="ml-2 text-xs text-dark-300 font-medium flex items-center gap-1.5">
            <Terminal className="w-3.5 h-3.5 text-accent" />
            {t('terminal.title', 'ai-job-agent-runtime')}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleCopyCmd}
            className="px-2.5 py-1 rounded-lg text-[11px] text-dark-300 hover:text-dark-50 bg-dark-700 hover:bg-accent transition-colors flex items-center gap-1"
          >
            {copied ? <Check className="w-3 h-3" /> : null}
            <span>{copied ? 'Copied' : 'copy run cmd'}</span>
          </button>
          <button
            type="button"
            onClick={handleRestart}
            className="p-1 rounded text-dark-400 hover:text-accent hover:bg-dark-700 transition-colors"
            title="Restart simulation"
          >
            <RefreshCw className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Terminal Output */}
      <div className="p-6 space-y-3 min-h-[250px] text-xs">
        <div className="text-dark-400 text-[11px]">
          $ python main.py --profile profile_config.json --headless
        </div>

        {steps.map((step, idx) => {
          if (idx > activeStep) return null;
          const isCurrent = idx === activeStep;
          return (
            <div
              key={idx}
              className={`flex items-start gap-3 transition-opacity duration-300 ${
                isCurrent ? 'text-dark-50' : 'text-dark-300'
              }`}
            >
              <span className="text-dark-500 select-none">[{idx + 1}]</span>
              <span className="px-2 py-0.5 rounded text-[10px] bg-accent/10 text-accent border border-accent/20">
                {step.tag}
              </span>
              <span className="flex-1 leading-relaxed">{step.text}</span>
            </div>
          );
        })}

        {activeStep < steps.length - 1 ? (
          <div className="flex items-center gap-2 text-accent animate-pulse">
            <span className="inline-block w-2 h-4 bg-accent" />
            <span className="text-[11px]">processing pipeline node...</span>
          </div>
        ) : (
          <div className="pt-2 text-[11px] text-green-400 flex items-center gap-2 font-semibold">
            <CheckCircle className="w-4 h-4 text-green-400" />
            <span>Pipeline completed successfully. Listening on IMAP socket.</span>
          </div>
        )}
      </div>
    </div>
  );
};

export default HeroTerminal;
