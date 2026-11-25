"use client";

import React from "react";
import UntouchedLeadsQueue from "@/components/analytics/UntouchedLeadsQueue";

export default function QueueAnalyticsPage() {
  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-1">
        <h2 className="text-base font-semibold text-slate-100 flex items-center gap-2">
          <span>Untouched Qualified Leads Queue</span>
          <span className="text-[11px] font-normal text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded-full border border-emerald-500/20">
            Priority Outreach
          </span>
        </h2>
        <p className="text-xs text-slate-400">
          Systematically review high-scoring opportunities (Score ≥ 70%) that have not received outreach yet, with direct recruiter contact verification.
        </p>
      </div>

      <UntouchedLeadsQueue />
    </div>
  );
}
