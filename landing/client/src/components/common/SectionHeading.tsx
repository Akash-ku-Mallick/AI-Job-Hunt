import React from 'react';
import { Sparkles } from 'lucide-react';

interface SectionHeadingProps {
  tag: string;
  heading: string;
  subheading?: string;
  center?: boolean;
}

export const SectionHeading: React.FC<SectionHeadingProps> = ({
  tag,
  heading,
  subheading,
  center = true,
}) => {
  return (
    <div className={`mb-12 reveal ${center ? 'text-center max-w-3xl mx-auto' : 'max-w-2xl'}`}>
      <div className={`inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full bg-accent/10 border border-accent/20 text-xs font-mono font-semibold text-accent mb-3 shadow-sm ${center ? 'mx-auto' : ''}`}>
        <Sparkles className="w-3 h-3 text-accent" />
        <span className="uppercase tracking-wider">{tag}</span>
      </div>
      <h2 className="text-3xl sm:text-4xl font-black tracking-tight text-dark-50 mb-3 leading-tight">
        {heading}
      </h2>
      {subheading && (
        <p className="text-sm sm:text-base text-dark-300 leading-relaxed font-normal">
          {subheading}
        </p>
      )}
    </div>
  );
};

export default SectionHeading;
