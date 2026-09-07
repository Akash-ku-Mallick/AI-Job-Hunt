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
    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-6 w-full max-w-4xl mx-auto">
      {metrics.map((item, idx) => {
        const Icon = item.icon;
        return (
          <div
            key={idx}
            className="flex items-center gap-3.5 p-4 rounded-2xl bg-[#faf1eb] border border-[#eac5ae] shadow-bronze-sm hover:border-[#c96e36] transition-all text-left group"
          >
            <div className="p-2.5 rounded-xl bg-[#f4e2d7] text-[#c96e36] group-hover:scale-110 transition-transform">
              <Icon className="w-5 h-5" />
            </div>
            <div>
              <div className="text-xs font-bold text-[#28160b] flex items-center gap-1">
                {item.label}
                <CheckCircle2 className="w-3.5 h-3.5 text-[#c96e36]" />
              </div>
              <div className="text-[11px] text-[#794220] font-mono mt-0.5">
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
