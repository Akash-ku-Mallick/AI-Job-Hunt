"use client";

import React from "react";
import { Loader2 } from "lucide-react";
import { useGetJobStatsQuery } from "@/lib/store/api/jobsApi";

export default function DashboardStats() {
  const { data: response, isLoading } = useGetJobStatsQuery();
  const stats = response?.stats;

  const offersCount = stats?.offersCount ?? 0;
  const totalJobs = stats?.totalJobs ?? 0;
  const autoAppliedJobs = stats?.autoAppliedJobs ?? 0;
  const filteredReadyJobs = stats?.filteredReadyJobs ?? 0;
  const archivedCount = stats?.archivedCount ?? 0;

  return (
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
      {/* 1. Offers Received */}
      <div className="bg-[#141720] border border-white/[0.07] rounded-xl p-4 flex flex-col justify-between">
        <div>
          <span className="text-xs font-medium text-slate-400">Offers received</span>
          <div className="flex items-baseline gap-2 mt-1">
            <h3 className="text-2xl font-semibold text-emerald-400 tabular-nums">{offersCount}</h3>
            {isLoading && <Loader2 size={12} className="animate-spin text-slate-500" />}
          </div>
        </div>
        <p className="text-[11px] text-slate-400 font-mono mt-2">Active contracts</p>
      </div>

      {/* 2. Filtered Jobs */}
      <div className="bg-[#141720] border border-white/[0.07] rounded-xl p-4 flex flex-col justify-between">
        <div>
          <span className="text-xs font-medium text-slate-400">Filtered listings</span>
          <div className="flex items-baseline gap-2 mt-1">
            <h3 className="text-2xl font-semibold text-slate-100 tabular-nums">{totalJobs}</h3>
            {isLoading && <Loader2 size={12} className="animate-spin text-slate-500" />}
            {archivedCount > 0 && (
              <span className="text-[11px] text-slate-400 font-mono" title={`${archivedCount} preserved in archive`}>
                ({archivedCount} archived)
              </span>
            )}
          </div>
        </div>
        <p className="text-[11px] text-slate-400 font-mono mt-2">Qualified criteria</p>
      </div>

      {/* 3. Auto-Applied */}
      <div className="bg-[#141720] border border-white/[0.07] rounded-xl p-4 flex flex-col justify-between">
        <div>
          <span className="text-xs font-medium text-slate-400">Auto-dispatched</span>
          <div className="flex items-baseline gap-2 mt-1">
            <h3 className="text-2xl font-semibold text-slate-100 tabular-nums">{autoAppliedJobs}</h3>
            {isLoading && <Loader2 size={12} className="animate-spin text-slate-500" />}
          </div>
        </div>
        <p className="text-[11px] text-slate-400 font-mono mt-2">Automated outreach</p>
      </div>

      {/* 4. Ready for Review */}
      <div className="bg-[#141720] border border-white/[0.07] rounded-xl p-4 flex flex-col justify-between">
        <div>
          <span className="text-xs font-medium text-slate-400">Pending review</span>
          <div className="flex items-baseline gap-2 mt-1">
            <h3 className="text-2xl font-semibold text-blue-400 tabular-nums">{filteredReadyJobs}</h3>
            {isLoading && <Loader2 size={12} className="animate-spin text-slate-500" />}
          </div>
        </div>
        <p className="text-[11px] text-slate-400 font-mono mt-2">Awaiting decision</p>
      </div>
    </div>
  );
}
