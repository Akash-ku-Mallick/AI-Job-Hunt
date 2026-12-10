import React from 'react';

export const ContributorSkeleton: React.FC = () => {
  return (
    <div className="bg-[#111114] p-6 rounded-xl border border-white/[0.08] shadow-dark-sm motion-safe:animate-pulse text-left">
      <div className="flex items-center gap-4 mb-5">
        <div className="w-12 h-12 rounded-xl bg-dark-700" />
        <div className="space-y-2 flex-1">
          <div className="h-4 w-32 bg-dark-600 rounded-md" />
          <div className="h-3 w-24 bg-dark-700 rounded-md" />
        </div>
      </div>
      <div className="space-y-2 mb-5">
        <div className="h-3 w-full bg-dark-700 rounded" />
        <div className="h-3 w-3/4 bg-dark-700 rounded" />
      </div>
      <div className="flex gap-2">
        <div className="h-6 w-16 bg-dark-600 rounded-md" />
        <div className="h-6 w-20 bg-dark-600 rounded-md" />
      </div>
    </div>
  );
};

export default ContributorSkeleton;
