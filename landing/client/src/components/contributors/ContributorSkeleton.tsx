import React from 'react';

export const ContributorSkeleton: React.FC = () => {
  return (
    <div className="bg-[#faf1eb] p-6 sm:p-7 rounded-3xl border border-[#eac5ae] shadow-bronze-sm animate-pulse text-left">
      <div className="flex items-center gap-4 mb-4">
        <div className="w-14 h-14 rounded-2xl bg-[#f4e2d7]" />
        <div className="space-y-2 flex-1">
          <div className="h-4 w-32 bg-[#eac5ae] rounded-lg" />
          <div className="h-3 w-24 bg-[#f4e2d7] rounded-lg" />
        </div>
      </div>
      <div className="space-y-2 mb-4">
        <div className="h-3 w-full bg-[#f4e2d7] rounded" />
        <div className="h-3 w-3/4 bg-[#f4e2d7] rounded" />
      </div>
      <div className="flex gap-2">
        <div className="h-6 w-16 bg-[#eac5ae] rounded-full" />
        <div className="h-6 w-20 bg-[#eac5ae] rounded-full" />
      </div>
    </div>
  );
};

export default ContributorSkeleton;
