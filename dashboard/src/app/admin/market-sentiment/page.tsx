"use client";

import React, { useEffect, useState, useCallback } from "react";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  PieChart,
  Pie,
  Cell,
} from "recharts";
import {
  TrendingUp,
  RefreshCw,
  Download,
  ShieldCheck,
  Sparkles,
  Lock,
  Building2,
  AlertTriangle,
} from "lucide-react";
import toast from "react-hot-toast";

const COLORS = ["#10b981", "#3b82f6", "#06b6d4", "#8b5cf6", "#f59e0b", "#ef4444", "#64748b"];

export default function AdminMarketSentimentPage() {
  const [days, setDays] = useState(30);
  const [snap, setSnap] = useState<any>(null);
  const [history, setHistory] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);

  const load = useCallback((d: number) => {
    setLoading(true);
    fetch(`/api/admin/market-sentiment?days=${d}`)
      .then((r) => r.json())
      .then((j) => {
        if (j.success) {
          setSnap(j.snapshot);
          setHistory(j.history || []);
        }
      })
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    load(days);
  }, [days, load]);

  const handleSaveSnapshot = async () => {
    setGenerating(true);
    try {
      const res = await fetch("/api/admin/market-sentiment", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ days }),
      });
      const json = await res.json();
      if (res.ok && json.success) {
        setSnap(json.snapshot);
        toast.success("Market sentiment snapshot saved");
        load(days);
      } else {
        toast.error(json.error || "Snapshot failed");
      }
    } catch {
      toast.error("Failed to generate snapshot");
    } finally {
      setGenerating(false);
    }
  };

  const handleExportJson = () => {
    if (!snap) return;
    const blob = new Blob([JSON.stringify(snap, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `market-sentiment-${days}d.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (loading && !snap) {
    return <p className="text-xs font-mono text-slate-500 py-16 text-center">Aggregating anonymized market sentiment...</p>;
  }
  if (!snap) return null;

  const idx = snap.indices || {};
  const priv = snap.privacy || {};
  const digest = snap.aiDigest || {};

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold text-slate-100 flex items-center gap-2">
            <TrendingUp className="w-5 h-5 text-amber-400" />
            <span>Job Market Sentiment Intelligence</span>
          </h1>
          <p className="text-xs text-slate-400">
            Cross-user anonymized hiring demand, employer responsiveness, and corporate cold-mail gatekeeping
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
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
            onClick={handleExportJson}
            className="px-3 py-1.5 rounded-lg bg-[#12151e] hover:bg-white/[0.06] border border-white/[0.08] text-xs text-slate-200 flex items-center gap-1.5 cursor-pointer"
          >
            <Download size={13} /> Export JSON
          </button>
          <button
            type="button"
            onClick={handleSaveSnapshot}
            disabled={generating}
            className="px-3.5 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-xs font-medium text-white flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw size={13} className={generating ? "animate-spin" : ""} />
            <span>{generating ? "Synthesizing..." : "Save AI Snapshot"}</span>
          </button>
        </div>
      </div>

      {/* k-Anonymity Banner */}
      <div className="bg-[#12151e] border border-white/[0.08] rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2 text-slate-300">
          <ShieldCheck size={15} className="text-emerald-400 shrink-0" />
          <span>
            Cohort: <span className="font-mono text-slate-100">{priv.activeCohortUsers}</span> active /{" "}
            <span className="font-mono text-slate-100">{priv.consentedUsers}</span> consented users (k-anonymity threshold:{" "}
            <span className="font-mono">{priv.kThreshold}</span>)
          </span>
        </div>
        {!priv.kAnonymousSatisfied && (
          <span className="text-[11px] font-mono text-amber-300 bg-amber-500/10 border border-amber-500/20 px-2 py-0.5 rounded">
            Early cohort (&lt; {priv.kThreshold} users) — directional view only
          </span>
        )}
      </div>

      {/* AI Market Sentiment Digest */}
      <div className="bg-gradient-to-br from-[#141824] to-[#11131b] border border-amber-500/25 rounded-xl p-5 space-y-3">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2">
            <Sparkles size={16} className="text-amber-400" />
            <h2 className="text-sm font-semibold text-slate-100">AI Executive Market Sentiment Brief</h2>
          </div>
          <span className="text-[11px] font-mono px-2.5 py-0.5 rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/30">
            Mood: {digest.marketMood || "BALANCED"}
          </span>
        </div>
        <p className="text-xs text-slate-200 leading-relaxed">{digest.headline}</p>
        {Array.isArray(digest.keySignals) && digest.keySignals.length > 0 && (
          <ul className="space-y-1 text-xs text-slate-400 list-disc pl-5">
            {digest.keySignals.map((sig: string, i: number) => (
              <li key={i}>{sig}</li>
            ))}
          </ul>
        )}
      </div>

      {/* 5 Sentiment Index Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        <div className="bg-[#12151e] border border-emerald-500/25 rounded-xl p-4">
          <p className="text-xs text-slate-400">Market Responsiveness</p>
          <p className="text-2xl font-bold font-mono text-emerald-400 mt-2">
            {idx.marketResponsivenessScore}/100
          </p>
          <p className="text-[11px] text-slate-500 mt-1">
            {idx.humanReplyRate}% human reply · {idx.positiveConversionRate}% positive
          </p>
        </div>

        <div className="bg-[#12151e] border border-white/[0.08] rounded-xl p-4">
          <p className="text-xs text-slate-400">Silent Failure Rate</p>
          <p className="text-2xl font-bold font-mono text-amber-400 mt-2">{idx.silentFailureRate}%</p>
          <p className="text-[11px] text-slate-500 mt-1">
            Median reply latency: {idx.medianReplyLatencyHours !== null ? `${idx.medianReplyLatencyHours}h` : "—"}
          </p>
        </div>

        <div className="bg-[#12151e] border border-white/[0.08] rounded-xl p-4">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Policy Lockdown (5.7.1)</span>
            <Lock size={14} className="text-rose-400" />
          </div>
          <p className="text-2xl font-bold font-mono text-rose-400 mt-2">{idx.policyLockdownRate}%</p>
          <p className="text-[11px] text-slate-500 mt-1">
            {snap.gatekeeping?.externalMailBlockedDomains || 0} / {snap.gatekeeping?.totalDomainsTracked || 0} domains
          </p>
        </div>

        <div className="bg-[#12151e] border border-white/[0.08] rounded-xl p-4">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Ghost / Spam Saturation</span>
            <AlertTriangle size={14} className="text-amber-300" />
          </div>
          <p className="text-2xl font-bold font-mono text-amber-300 mt-2">{idx.ghostSpamSaturationRate}%</p>
          <p className="text-[11px] text-slate-500 mt-1">Agency or poor-JD rejections</p>
        </div>

        <div className="bg-[#12151e] border border-white/[0.08] rounded-xl p-4 col-span-2 lg:col-span-1">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>GCC vs Domestic</span>
            <Building2 size={14} className="text-blue-400" />
          </div>
          <p className="text-xl font-bold font-mono text-blue-400 mt-2">
            {snap.supply?.gccVsDomestic?.gccJobs || 0} / {snap.supply?.gccVsDomestic?.domesticJobs || 0}
          </p>
          <p className="text-[11px] text-slate-500 mt-1">
            Avg AI Thread Score: {idx.avgThreadScore !== null ? `${idx.avgThreadScore}/100` : "—"}
          </p>
        </div>
      </div>

      {/* Charts: Role Demand & Outreach Outcomes */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 bg-[#12151e] border border-white/[0.08] rounded-xl p-5 space-y-3">
          <h2 className="text-sm font-semibold text-slate-100">Hiring Demand by Role Family</h2>
          <div className="h-64 w-full">
            {(snap.supply?.roleFamilies || []).length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={snap.supply.roleFamilies}>
                  <XAxis dataKey="role" stroke="#94a3b8" fontSize={11} />
                  <YAxis stroke="#94a3b8" fontSize={11} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "#0d0f16",
                      borderColor: "rgba(255,255,255,0.1)",
                      borderRadius: "8px",
                      fontSize: "12px",
                    }}
                  />
                  <Bar dataKey="jobCount" fill="#f59e0b" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-full flex items-center justify-center text-xs font-mono text-slate-500">
                No role demand data meeting cohort threshold yet.
              </div>
            )}
          </div>
        </div>

        <div className="lg:col-span-5 bg-[#12151e] border border-white/[0.08] rounded-xl p-5 space-y-3">
          <h2 className="text-sm font-semibold text-slate-100">Outreach Outcome Sentiment</h2>
          <div className="h-64 w-full">
            {(snap.demand?.outcomes || []).length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={snap.demand.outcomes}
                    dataKey="count"
                    nameKey="outcome"
                    cx="50%"
                    cy="50%"
                    innerRadius={45}
                    outerRadius={80}
                    paddingAngle={3}
                  >
                    {snap.demand.outcomes.map((_: any, i: number) => (
                      <Cell key={i} fill={COLORS[i % COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "#0d0f16",
                      borderColor: "rgba(255,255,255,0.1)",
                      borderRadius: "8px",
                      fontSize: "12px",
                    }}
                  />
                </PieChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-full flex items-center justify-center text-xs font-mono text-slate-500">
                No tracked threads in this window.
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Work Mode, Rejection Themes & Snapshot History */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="bg-[#12151e] border border-white/[0.08] rounded-xl p-5 space-y-2.5">
          <h3 className="text-sm font-semibold text-slate-100">Work-Mode Supply Split</h3>
          {Object.entries(snap.supply?.workModes || {}).map(([mode, count]) => (
            <div key={mode} className="flex justify-between bg-black/30 rounded-lg px-3 py-2 text-xs font-mono">
              <span className="capitalize text-slate-300">{mode}</span>
              <span className="text-slate-100">{String(count)}</span>
            </div>
          ))}
        </div>

        <div className="bg-[#12151e] border border-white/[0.08] rounded-xl p-5 space-y-2.5">
          <h3 className="text-sm font-semibold text-slate-100">Top Candidate Rejection Themes</h3>
          {(snap.supply?.rejectionThemes || []).length === 0 ? (
            <p className="text-xs font-mono text-slate-500">No rejections logged in window.</p>
          ) : (
            snap.supply.rejectionThemes.map((r: any) => (
              <div key={r.reason} className="flex justify-between bg-black/30 rounded-lg px-3 py-2 text-xs font-mono">
                <span className="text-slate-300">{r.reason}</span>
                <span className="text-rose-300">{r.count}</span>
              </div>
            ))
          )}
        </div>

        <div className="bg-[#12151e] border border-white/[0.08] rounded-xl p-5 space-y-2.5">
          <h3 className="text-sm font-semibold text-slate-100">Saved Snapshots ({history.length})</h3>
          {history.length === 0 ? (
            <p className="text-xs font-mono text-slate-500">Click &ldquo;Save AI Snapshot&rdquo; to archive a period.</p>
          ) : (
            history.map((h) => (
              <div key={h._id} className="bg-black/30 rounded-lg px-3 py-2 text-xs font-mono space-y-0.5">
                <div className="flex justify-between">
                  <span className="text-amber-300">{h.aiDigest?.marketMood || "BALANCED"}</span>
                  <span className="text-slate-400">{new Date(h.generatedAt).toLocaleDateString()}</span>
                </div>
                <p className="text-[11px] text-slate-300">
                  Responsiveness: {h.indices?.marketResponsivenessScore ?? "—"}/100 ({h.periodDays}d)
                </p>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
