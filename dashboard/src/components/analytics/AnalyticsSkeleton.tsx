"use client";

import React from "react";

export default function AnalyticsSkeleton() {
  return (
    <div className="space-y-6 animate-pulse">
      {/* Metric Cards Skeleton */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {[1, 2, 3, 4].map((i) => (
          <div
            key={i}
            className="p-4 rounded-xl bg-[#141720] border border-white/[0.07] shadow-md space-y-3"
          >
            <div className="flex items-center justify-between">
              <div className="h-3 w-24 bg-slate-800 rounded" />
              <div className="w-5 h-5 bg-slate-800 rounded-md" />
            </div>
            <div className="h-7 w-20 bg-slate-700/80 rounded" />
            <div className="h-2.5 w-32 bg-slate-800/60 rounded" />
          </div>
        ))}
      </div>

      {/* Main Chart / Grid Skeleton */}
      <div className="p-5 sm:p-6 rounded-xl bg-[#141720] border border-white/[0.07] shadow-xl space-y-4">
        <div className="flex items-center justify-between">
          <div className="space-y-2">
            <div className="h-4 w-48 bg-slate-700 rounded" />
            <div className="h-3 w-72 bg-slate-800 rounded" />
          </div>
          <div className="h-6 w-28 bg-slate-800 rounded-lg" />
        </div>

        {/* Chart representation */}
        <div className="h-64 w-full bg-[#0d0f16] rounded-lg border border-white/[0.04] p-4 flex flex-col justify-end gap-3">
          <div className="flex items-end justify-between gap-2 h-44 px-4">
            {[40, 65, 85, 55, 95, 70, 45, 80, 60, 90, 75, 50].map((h, idx) => (
              <div
                key={idx}
                className="flex-1 bg-slate-800/60 rounded-t transition-all"
                style={{ height: `${h}%` }}
              />
            ))}
          </div>
          <div className="h-3 w-full bg-slate-800/40 rounded" />
        </div>
      </div>

      {/* Table / List Skeleton */}
      <div className="p-5 sm:p-6 rounded-xl bg-[#141720] border border-white/[0.07] shadow-xl space-y-3">
        <div className="h-4 w-40 bg-slate-700 rounded mb-4" />
        {[1, 2, 3, 4].map((row) => (
          <div
            key={row}
            className="flex items-center justify-between py-3 border-b border-white/[0.03] last:border-0"
          >
            <div className="flex items-center gap-3">
              <div className="w-3 h-3 rounded-full bg-slate-800" />
              <div className="h-3 w-36 bg-slate-800 rounded" />
            </div>
            <div className="flex items-center gap-4">
              <div className="h-3 w-16 bg-slate-800 rounded" />
              <div className="h-3 w-12 bg-slate-800 rounded" />
              <div className="h-5 w-20 bg-slate-800/80 rounded" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
