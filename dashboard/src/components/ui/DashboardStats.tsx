"use client";

import React from "react";
import { CheckCircle2, Briefcase, Zap, Clock, Loader2 } from "lucide-react";
import { useGetJobStatsQuery } from "@/lib/store/api/jobsApi";

export default function DashboardStats() {
  const { data: response, isLoading, isFetching } = useGetJobStatsQuery();
  const stats = response?.stats;

  const offersCount = stats?.offersCount ?? 0;
  const totalJobs = stats?.totalJobs ?? 0;
  const autoAppliedJobs = stats?.autoAppliedJobs ?? 0;
  const filteredReadyJobs = stats?.filteredReadyJobs ?? 0;
  const archivedCount = stats?.archivedCount ?? 0;

  return (
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
      {/* 1. Offers Received */}
      <div className="bg-slate-900/60 border border-slate-800/80 rounded-2xl p-4 flex items-center justify-between shadow-lg hover:border-emerald-500/40 transition-all group">
        <div>
          <p className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider text-emerald-400">Offers Received</p>
          <div className="flex items-baseline gap-2 mt-0.5">
            <h3 className="text-2xl font-black text-emerald-400">{offersCount}</h3>
            {isLoading && <Loader2 size={12} className="animate-spin text-emerald-400" />}
          </div>
          <p className="text-[10px] text-slate-500 mt-0.5">Formal Job Contracts</p>
        </div>
        <div className="w-10 h-10 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 flex items-center justify-center group-hover:scale-110 transition-transform">
          <CheckCircle2 size={20} />
        </div>
      </div>

      {/* 2. Filtered JDs */}
      <div className="bg-slate-900/60 border border-slate-800/80 rounded-2xl p-4 flex items-center justify-between shadow-lg hover:border-indigo-500/40 transition-all group">
        <div>
          <p className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">Filtered JDs</p>
          <div className="flex items-baseline gap-2 mt-0.5">
            <h3 className="text-2xl font-black text-white">{totalJobs}</h3>
            {isLoading && <Loader2 size={12} className="animate-spin text-indigo-400" />}
            {archivedCount > 0 && (
              <span className="text-[10px] text-slate-400 font-mono" title={`${archivedCount} soft-deleted jobs preserved in archive`}>
                ({archivedCount} archived)
              </span>
            )}
          </div>
          <p className="text-[10px] text-slate-500 mt-0.5">Active Qualified Records</p>
        </div>
        <div className="w-10 h-10 rounded-2xl bg-indigo-500/10 border border-indigo-500/20 text-indigo-400 flex items-center justify-center group-hover:scale-110 transition-transform">
          <Briefcase size={20} />
        </div>
      </div>

      {/* 3. Auto-Applied */}
      <div className="bg-slate-900/60 border border-slate-800/80 rounded-2xl p-4 flex items-center justify-between shadow-lg hover:border-emerald-500/40 transition-all group">
        <div>
          <p className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">Auto-Applied</p>
          <div className="flex items-baseline gap-2 mt-0.5">
            <h3 className="text-2xl font-black text-emerald-300">{autoAppliedJobs}</h3>
            {isLoading && <Loader2 size={12} className="animate-spin text-emerald-400" />}
          </div>
          <p className="text-[10px] text-slate-500 mt-0.5">Dispatched in Background</p>
        </div>
        <div className="w-10 h-10 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 flex items-center justify-center group-hover:scale-110 transition-transform">
          <Zap size={20} />
        </div>
      </div>

      {/* 4. Ready for Review */}
      <div className="bg-slate-900/60 border border-slate-800/80 rounded-2xl p-4 flex items-center justify-between shadow-lg hover:border-amber-500/40 transition-all group">
        <div>
          <p className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">Ready for Review</p>
          <div className="flex items-baseline gap-2 mt-0.5">
            <h3 className="text-2xl font-black text-amber-400">{filteredReadyJobs}</h3>
            {isLoading && <Loader2 size={12} className="animate-spin text-amber-400" />}
          </div>
          <p className="text-[10px] text-slate-500 mt-0.5">Awaiting JD Parser Action</p>
        </div>
        <div className="w-10 h-10 rounded-2xl bg-amber-500/10 border border-amber-500/20 text-amber-400 flex items-center justify-center group-hover:scale-110 transition-transform">
          <Clock size={20} />
        </div>
      </div>
    </div>
  );
}
