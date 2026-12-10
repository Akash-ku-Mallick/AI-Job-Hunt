import React from 'react';
import { useTranslation } from 'react-i18next';
import { Zap, ShieldCheck, Code } from 'lucide-react';

export const MetricBadges: React.FC = () => {
  const { t } = useTranslation();

  const metrics = [
    {
      icon: Zap,
      label: t('hero.statApplications', 'Groq, OpenRouter & Ollama Queue'),
      detail: '429 failover + credit tracking',
    },
    {
      icon: ShieldCheck,
      label: t('hero.statAccuracy', '100% Factual ATS & Outreach'),
      detail: '6 boards + LinkedIn intent lists',
    },
    {
      icon: Code,
      label: t('hero.statOpenSource', 'Source-Available (Personal Use)'),
      detail: 'Copyright (c) 2026 Akash K. Mallick',
    },
  ];

  return (
    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2 w-full">
      {metrics.map((item) => {
        const Icon = item.icon;
        return (
          <div
            key={item.label}
            className="flex items-center gap-3.5 p-4 rounded-xl bg-[#111114] border border-white/[0.08] text-left"
          >
            <div className="w-9 h-9 rounded-lg bg-accent/10 border border-accent/20 text-accent flex items-center justify-center shrink-0">
              <Icon className="w-4 h-4" strokeWidth={1.75} />
            </div>
            <div className="min-w-0">
              <div className="text-xs font-semibold text-dark-50 truncate">
                {item.label}
              </div>
              <div className="text-xs text-dark-300 font-mono mt-0.5 truncate">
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
