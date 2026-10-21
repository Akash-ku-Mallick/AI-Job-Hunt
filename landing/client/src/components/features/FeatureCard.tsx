import React from 'react';
import { LucideIcon } from 'lucide-react';

interface FeatureCardProps {
  icon: LucideIcon;
  title: string;
  description: string;
  tag?: string;
  index?: number;
}

export const FeatureCard: React.FC<FeatureCardProps> = ({
  icon: Icon,
  title,
  description,
  tag,
  index = 0,
}) => {
  return (
    <div
      className="reveal bg-dark-800 p-6 sm:p-7 rounded-3xl border border-white/[0.06] shadow-dark-sm hover:border-accent/20 hover:shadow-glow-sm transition-all duration-300 group flex flex-col justify-between text-left"
      style={{ '--stagger-index': index } as React.CSSProperties}
    >
      <div>
        <div className="flex items-center justify-between mb-5">
          <div className="p-3 rounded-2xl bg-accent/10 text-accent group-hover:bg-accent group-hover:text-white group-hover:scale-105 transition-all duration-200">
            <Icon className="w-6 h-6" />
          </div>
          {tag && (
            <span className="px-3 py-1 rounded-full text-[10px] font-mono font-bold uppercase tracking-wider bg-dark-700 text-dark-200 border border-white/[0.06]">
              {tag}
            </span>
          )}
        </div>
        <h3 className="text-lg font-bold text-dark-50 group-hover:text-accent transition-colors mb-2">
          {title}
        </h3>
        <p className="text-xs sm:text-sm text-dark-200 leading-relaxed font-normal">
          {description}
        </p>
      </div>

      <div className="mt-6 pt-4 border-t border-white/[0.04] flex items-center justify-between text-[11px] font-mono text-dark-300 group-hover:text-accent transition-colors">
        <span>Autonomous Subsystem</span>
        <span className="opacity-0 group-hover:opacity-100 transition-opacity">→</span>
      </div>
    </div>
  );
};

export default FeatureCard;
