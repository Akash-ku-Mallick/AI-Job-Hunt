import React from 'react';
import { LucideIcon, ArrowDown } from 'lucide-react';

interface PipelineStepProps {
  stepNumber: number;
  icon: LucideIcon;
  title: string;
  description: string;
  tool: string;
  isLast?: boolean;
}

export const PipelineStep: React.FC<PipelineStepProps> = ({
  stepNumber,
  icon: Icon,
  title,
  description,
  tool,
  isLast = false,
}) => {
  return (
    <div className="flex flex-col items-center flex-1 w-full text-center relative group">
      <div className="w-full bg-[#faf1eb] p-6 rounded-3xl border border-[#eac5ae] shadow-bronze-sm group-hover:border-[#c96e36] group-hover:shadow-bronze-md transition-all flex flex-col items-center">
        {/* Step Badge */}
        <div className="flex items-center justify-between w-full mb-4">
          <span className="text-[10px] font-mono font-bold px-2.5 py-0.5 rounded-full bg-[#f4e2d7] text-[#c96e36] border border-[#eac5ae]">
            STEP 0{stepNumber}
          </span>
          <span className="text-[10px] font-mono font-semibold text-[#794220]">
            {tool}
          </span>
        </div>

        {/* Icon */}
        <div className="p-3.5 rounded-2xl bg-[#f4e2d7] text-[#c96e36] group-hover:bg-[#c96e36] group-hover:text-white group-hover:scale-105 transition-all mb-3.5">
          <Icon className="w-6 h-6" />
        </div>

        {/* Content */}
        <h4 className="text-sm font-bold text-[#28160b] mb-1.5 group-hover:text-[#c96e36] transition-colors">
          {title}
        </h4>
        <p className="text-xs text-[#794220] leading-relaxed">
          {description}
        </p>
      </div>

      {/* Down arrow for mobile/stacked views */}
      {!isLast && (
        <div className="lg:hidden my-2 text-[#dfa886]">
          <ArrowDown className="w-4 h-4" />
        </div>
      )}
    </div>
  );
};

export default PipelineStep;
