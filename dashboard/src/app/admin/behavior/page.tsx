"use client";

import React, { useEffect, useState } from "react";
import { Activity, AlertTriangle, Sparkles, RefreshCw } from "lucide-react";

export default function AdminBehaviorPage() {
  const [days, setDays] = useState(30);
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  const load = (d: number) => {
    setLoading(true);
    fetch(`/api/admin/behavior?days=${d}`)
      .then((r) => r.json())
      .then((j) => {
        if (j.success) setData(j.data);
      })
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load(days);
  }, [days]);

  if (loading && !data) {
    return <p className="text-xs font-mono text-slate-500 py-16 text-center">Loading behavioral telemetry...</p>;
  }
  if (!data) return null;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold text-slate-100">User Behavior & Friction Analysis</h1>
          <p className="text-xs text-slate-400">
            Route engagement, AI draft edit behavior, candidate rejection drivers, and bounce recovery
          </p>
        </div>
        <div className="flex items-center gap-2">
          {[7, 30, 90].map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => setDays(d)}
              className={`px-2.5 py-1.5 rounded-lg text-xs font-mono border cursor-pointer ${
                days === d ? "bg-amber-600 text-white border-amber-500" : "bg-[#12151e] text-slate-400 border-white/[0.08]"
              }`}
            >
              {d}d
            </button>
          ))}
          <button
            type="button"
            onClick={() => load(days)}
            className="p-2 rounded-lg bg-[#12151e] border border-white/[0.08] text-slate-300 cursor-pointer"
          >
            <RefreshCw size={13} className={loading ? "animate-spin" : ""} />
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-[#12151e] border border-white/[0.08] rounded-xl p-4">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>AI Draft Verbatim Acceptance</span>
            <Sparkles size={15} className="text-blue-400" />
          </div>
          <p className="text-2xl font-bold font-mono text-blue-400 mt-2">
            {data.aiDraftBehavior?.verbatimAcceptanceRate !== null
              ? `${data.aiDraftBehavior.verbatimAcceptanceRate}%`
              : "—"}
          </p>
          <p className="text-[11px] text-slate-500 mt-1">
            {data.aiDraftBehavior?.editedDrafts || 0} edited / {data.aiDraftBehavior?.totalDrafts || 0} drafts
          </p>
        </div>

        <div className="bg-[#12151e] border border-white/[0.08] rounded-xl p-4">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Tracked Route Views</span>
            <Activity size={15} className="text-emerald-400" />
          </div>
          <p className="text-2xl font-bold font-mono text-emerald-400 mt-2">
            {(data.routeEngagement || []).reduce((acc: number, r: any) => acc + r.views, 0)}
          </p>
          <p className="text-[11px] text-slate-500 mt-1">
            Across {(data.routeEngagement || []).length} active routes
          </p>
        </div>

        <div className="bg-[#12151e] border border-white/[0.08] rounded-xl p-4">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Friction / Error Signals</span>
            <AlertTriangle size={15} className="text-amber-400" />
          </div>
          <p className="text-2xl font-bold font-mono text-amber-400 mt-2">
            {(data.frictionSignals || []).reduce((acc: number, f: any) => acc + f.count, 0)}
          </p>
          <p className="text-[11px] text-slate-500 mt-1">Logged client/workflow friction events</p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-[#12151e] border border-white/[0.08] rounded-xl p-5 space-y-3">
          <h2 className="text-sm font-semibold text-slate-100">Route Engagement & Dwell Time</h2>
          <div className="space-y-2">
            {(data.routeEngagement || []).length === 0 ? (
              <p className="text-xs text-slate-500 font-mono">No telemetry events recorded yet.</p>
            ) : (
              data.routeEngagement.map((r: any) => (
                <div key={r.route} className="flex items-center justify-between bg-black/30 rounded-lg px-3 py-2 text-xs font-mono">
                  <span className="text-slate-200 truncate">{r.route}</span>
                  <span className="text-slate-400">
                    {r.views} views · {r.uniqueUsers} users {r.avgDwellSec ? `· ${r.avgDwellSec}s avg` : ""}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="bg-[#12151e] border border-white/[0.08] rounded-xl p-5 space-y-3">
          <h2 className="text-sm font-semibold text-slate-100">Candidate Rejection Drivers (Jobs)</h2>
          <div className="space-y-2">
            {(data.rejectionReasons || []).map((r: any) => (
              <div key={r.reason} className="flex items-center justify-between bg-black/30 rounded-lg px-3 py-2 text-xs font-mono">
                <span className="text-slate-200">
                  {r.reason}{" "}
                  <span className="text-[10px] text-slate-500">({r.kind})</span>
                </span>
                <span className="text-rose-300 font-semibold">{r.count}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-[#12151e] border border-white/[0.08] rounded-xl p-5 space-y-3">
          <h2 className="text-sm font-semibold text-slate-100">Failure Recovery Behavior</h2>
          <div className="space-y-2">
            {(data.failureRecovery || []).length === 0 ? (
              <p className="text-xs text-slate-500 font-mono">No failed threads in window.</p>
            ) : (
              data.failureRecovery.map((b: any) => (
                <div key={b.status} className="flex items-center justify-between bg-black/30 rounded-lg px-3 py-2 text-xs font-mono">
                  <span className="text-slate-200">{b.status}</span>
                  <span className="text-amber-300">
                    {b.followedUp}/{b.total} followed up ({b.recoveryRate}%)
                  </span>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="bg-[#12151e] border border-white/[0.08] rounded-xl p-5 space-y-3">
          <h2 className="text-sm font-semibold text-slate-100">Automation Run Health</h2>
          <div className="space-y-2">
            {(data.automationRunHealth || []).map((a: any) => (
              <div key={a.status} className="flex items-center justify-between bg-black/30 rounded-lg px-3 py-2 text-xs font-mono">
                <span className="text-slate-200">{a.status}</span>
                <span className="text-slate-300">{a.count} runs</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
