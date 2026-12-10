import React from 'react';
import { LucideIcon } from 'lucide-react';

interface FeatureCardProps {
  icon: LucideIcon;
  title: string;
  description: string;
  tag?: string;
}

export const FeatureCard: React.FC<FeatureCardProps> = ({
  icon: Icon,
  title,
  description,
  tag,
}) => {
  return (
    <div className="bg-[#111114] p-6 rounded-xl border border-white/[0.08] shadow-dark-sm flex flex-col justify-between text-left">
      <div>
        <div className="flex items-center justify-between gap-3 mb-5">
          <div className="w-10 h-10 rounded-lg bg-accent/10 border border-accent/20 text-accent flex items-center justify-center shrink-0">
            <Icon className="w-5 h-5" strokeWidth={1.75} />
          </div>
          {tag && (
            <span className="px-2.5 py-1 rounded-md text-xs font-mono bg-dark-800 text-dark-200 border border-white/[0.07]">
              {tag}
            </span>
          )}
        </div>
        <h3 className="text-base font-semibold text-dark-50 mb-2 tracking-tight">
          {title}
        </h3>
        <p className="text-sm text-dark-200 leading-relaxed font-normal">
          {description}
        </p>
      </div>

      <div className="mt-6 pt-3.5 border-t border-white/[0.06] text-xs font-mono text-dark-300">
        Autonomous subsystem
      </div>
    </div>
  );
};

export default FeatureCard;
