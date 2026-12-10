import React from 'react';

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
    <div className={`mb-12 ${center ? 'text-center max-w-2xl mx-auto' : 'max-w-2xl'}`}>
      <div className="inline-block px-3 py-1 rounded-md bg-accent/10 border border-accent/20 text-xs font-mono font-medium text-accent-light mb-3">
        {tag}
      </div>
      <h2 className="text-3xl sm:text-4xl font-semibold tracking-[-0.02em] text-dark-50 mb-3 leading-tight">
        {heading}
      </h2>
      {subheading && (
        <p className="text-sm sm:text-base text-dark-200 leading-relaxed font-normal">
          {subheading}
        </p>
      )}
    </div>
  );
};

export default SectionHeading;
