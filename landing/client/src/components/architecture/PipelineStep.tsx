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
    <div className="flex flex-col items-center flex-1 w-full text-left">
      <div className="w-full h-full bg-[#111114] p-5 rounded-xl border border-white/[0.08] shadow-dark-sm flex flex-col">
        <div className="flex items-center justify-between gap-2 w-full mb-4">
          <span className="text-xs font-mono font-medium tabular-nums px-2 py-0.5 rounded-md bg-accent/10 text-accent-light border border-accent/20">
            Step 0{stepNumber}
          </span>
          <span className="text-xs font-mono text-dark-300 truncate">
            {tool}
          </span>
        </div>

        <div className="w-10 h-10 rounded-lg bg-accent/10 border border-accent/20 text-accent flex items-center justify-center mb-3.5">
          <Icon className="w-5 h-5" strokeWidth={1.75} />
        </div>

        <h3 className="text-sm font-semibold text-dark-50 mb-1.5">
          {title}
        </h3>
        <p className="text-xs text-dark-200 leading-relaxed">
          {description}
        </p>
      </div>

      {!isLast && (
        <div className="lg:hidden my-2 text-dark-400" aria-hidden="true">
          <ArrowDown className="w-4 h-4" strokeWidth={1.75} />
        </div>
      )}
    </div>
  );
};

export default PipelineStep;
