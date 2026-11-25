import React from 'react';

export const ContributorSkeleton: React.FC = () => {
  return (
    <div className="bg-dark-800 p-6 sm:p-7 rounded-3xl border border-white/[0.06] shadow-dark-sm animate-pulse text-left">
      <div className="flex items-center gap-4 mb-4">
        <div className="w-14 h-14 rounded-2xl bg-dark-700" />
        <div className="space-y-2 flex-1">
          <div className="h-4 w-32 bg-dark-600 rounded-lg" />
          <div className="h-3 w-24 bg-dark-700 rounded-lg" />
        </div>
      </div>
      <div className="space-y-2 mb-4">
        <div className="h-3 w-full bg-dark-700 rounded" />
        <div className="h-3 w-3/4 bg-dark-700 rounded" />
      </div>
      <div className="flex gap-2">
        <div className="h-6 w-16 bg-dark-600 rounded-full" />
        <div className="h-6 w-20 bg-dark-600 rounded-full" />
      </div>
    </div>
  );
};

export default ContributorSkeleton;
