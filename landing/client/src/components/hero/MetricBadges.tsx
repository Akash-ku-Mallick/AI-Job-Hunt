import React from 'react';
import { useTranslation } from 'react-i18next';
import { Zap, ShieldCheck, Code, CheckCircle2 } from 'lucide-react';

export const MetricBadges: React.FC = () => {
  const { t } = useTranslation();

  const metrics = [
    {
      icon: Zap,
      label: t('hero.statApplications', '10x Faster Job Applications'),
      detail: 'Automated extraction & synthesis',
    },
    {
      icon: ShieldCheck,
      label: t('hero.statAccuracy', '100% Factual ATS Tailoring'),
      detail: 'Zero hallucinated credentials',
    },
    {
      icon: Code,
      label: t('hero.statOpenSource', '100% Free & Open Source'),
      detail: 'MIT Licensed developer tool',
    },
  ];

  return (
    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-6 w-full max-w-4xl mx-auto reveal-stagger">
      {metrics.map((item, idx) => {
        const Icon = item.icon;
        return (
          <div
            key={idx}
            className="reveal flex items-center gap-3.5 p-4 rounded-2xl bg-dark-800 border border-white/[0.06] shadow-dark-sm hover:border-accent/20 hover:shadow-glow-sm transition-all text-left group"
            style={{ '--stagger-index': idx } as React.CSSProperties}
          >
            <div className="p-2.5 rounded-xl bg-accent/10 text-accent group-hover:bg-accent group-hover:text-white group-hover:scale-110 transition-all">
              <Icon className="w-5 h-5" />
            </div>
            <div>
              <div className="text-xs font-bold text-dark-50 flex items-center gap-1">
                {item.label}
                <CheckCircle2 className="w-3.5 h-3.5 text-accent" />
              </div>
              <div className="text-[11px] text-dark-300 font-mono mt-0.5">
                {item.detail}
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
};

export default MetricBadges;
