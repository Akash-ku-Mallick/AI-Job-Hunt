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
    <div className="bg-[#faf1eb] p-6 sm:p-7 rounded-3xl border border-[#eac5ae] shadow-bronze-sm hover:border-[#c96e36] hover:shadow-bronze-md transition-all duration-300 group flex flex-col justify-between text-left">
      <div>
        <div className="flex items-center justify-between mb-5">
          <div className="p-3 rounded-2xl bg-[#f4e2d7] text-[#c96e36] group-hover:bg-[#c96e36] group-hover:text-white group-hover:scale-105 transition-all duration-200">
            <Icon className="w-6 h-6" />
          </div>
          {tag && (
            <span className="px-3 py-1 rounded-full text-[10px] font-mono font-bold uppercase tracking-wider bg-[#f4e2d7] text-[#794220] border border-[#eac5ae]">
              {tag}
            </span>
          )}
        </div>
        <h3 className="text-lg font-bold text-[#28160b] group-hover:text-[#c96e36] transition-colors mb-2">
          {title}
        </h3>
        <p className="text-xs sm:text-sm text-[#794220] leading-relaxed font-normal">
          {description}
        </p>
      </div>

      <div className="mt-6 pt-4 border-t border-[#eac5ae]/60 flex items-center justify-between text-[11px] font-mono text-[#794220] group-hover:text-[#c96e36] transition-colors">
        <span>Autonomous Subsystem</span>
        <span className="opacity-0 group-hover:opacity-100 transition-opacity">→</span>
      </div>
    </div>
  );
};

export default FeatureCard;
