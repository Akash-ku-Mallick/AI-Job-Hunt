import React from 'react';
import { LucideIcon, ArrowDown } from 'lucide-react';

interface PipelineStepProps {
  stepNumber: number;
  icon: LucideIcon;
  title: string;
  description: string;
  tool: string;
  isLast?: boolean;
  index?: number;
}

export const PipelineStep: React.FC<PipelineStepProps> = ({
  stepNumber,
  icon: Icon,
  title,
  description,
  tool,
  isLast = false,
  index = 0,
}) => {
  return (
    <div
      className="reveal flex flex-col items-center flex-1 w-full text-center relative group"
      style={{ '--stagger-index': index } as React.CSSProperties}
    >
      <div className="w-full bg-dark-800 p-6 rounded-3xl border border-white/[0.06] shadow-dark-sm group-hover:border-accent/20 group-hover:shadow-glow-sm transition-all flex flex-col items-center">
        <div className="flex items-center justify-between w-full mb-4">
          <span className="text-[10px] font-mono font-bold px-2.5 py-0.5 rounded-full bg-accent/10 text-accent border border-accent/20">
            STEP 0{stepNumber}
          </span>
          <span className="text-[10px] font-mono font-semibold text-dark-400">
            {tool}
          </span>
        </div>

        <div className="p-3.5 rounded-2xl bg-accent/10 text-accent group-hover:bg-accent group-hover:text-white group-hover:scale-105 transition-all mb-3.5">
          <Icon className="w-6 h-6" />
        </div>

        <h4 className="text-sm font-bold text-dark-50 mb-1.5 group-hover:text-accent transition-colors">
          {title}
        </h4>
        <p className="text-xs text-dark-300 leading-relaxed">
          {description}
        </p>
      </div>

      {!isLast && (
        <div className="lg:hidden my-2 text-accent/40">
          <ArrowDown className="w-4 h-4" />
        </div>
      )}
    </div>
  );
};

export default PipelineStep;
