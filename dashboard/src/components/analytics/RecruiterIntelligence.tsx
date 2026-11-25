"use client";

import React, { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import {
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  Tooltip,
  Legend,
} from "recharts";
import {
  Users,
  MailCheck,
  MessageSquare,
  Award,
  Sparkles,
  Building,
  RefreshCw,
  TrendingUp,
  AlertTriangle,
  ExternalLink,
} from "lucide-react";
import toast from "react-hot-toast";
import { RecruiterAnalyticsResponse } from "@/lib/analytics/aggregations";
import EmailThreadBadge from "@/components/ui/EmailThreadBadge";

interface RecruiterIntelligenceProps {
  range: string;
  startDate?: string;
  endDate?: string;
}

export default function RecruiterIntelligence({
  range,
  startDate,
  endDate,
}: RecruiterIntelligenceProps) {
  const [data, setData] = useState<RecruiterAnalyticsResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [syncing, setSyncing] = useState<boolean>(false);
  const [threadFilter, setThreadFilter] = useState<"all" | "succeeded" | "failed">("all");

  const loadAnalytics = useCallback(() => {
    let url = `/api/analytics/recruiters?range=${range}`;
    if (range === "custom" && startDate && endDate) {
      url += `&startDate=${startDate}&endDate=${endDate}`;
    }
    setLoading(true);
    fetch(url)
      .then((r) => r.json())
      .then((json) => {
        if (json.success && json.data) setData(json.data);
      })
      .catch((err) => console.error("Error loading recruiter analytics:", err))
      .finally(() => setLoading(false));
  }, [range, startDate, endDate]);

  useEffect(() => {
    loadAnalytics();
  }, [loadAnalytics]);

  const handleSyncThreads = async () => {
    setSyncing(true);
    try {
      const res = await fetch("/api/email/threads", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "sync" }),
      });
      const json = await res.json();
      if (res.ok && json.success) {
        toast.success(
          `Synced! ${json.processed ?? 0} matched replies, ${json.silentFailedMarked ?? 0} silent failures flagged.`
        );
        loadAnalytics();
      } else {
        toast.error(json.error || "Sync failed");
      }
    } catch {
      toast.error("Failed to sync email threads");
    } finally {
      setSyncing(false);
    }
  };

  if (loading && !data) {
    return (
      <div className="py-24 text-center text-slate-500 font-mono text-xs">
        Loading HR contacts enrichment and outbound delivery metrics...
      </div>
    );
  }

  if (!data) return null;

  const filteredThreads = (data.recentTrackedThreads || []).filter((t) => {
    if (threadFilter === "succeeded") return ["replied", "interview", "offer"].includes(t.status);
    if (threadFilter === "failed") return ["bounced", "silent_failed"].includes(t.status);
    return true;
  });

  return (
    <div className="space-y-6">
      {/* Header Bar with Privacy-Scoped Sync CTA */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-[#141720] border border-white/[0.07] rounded-xl p-4">
        <div>
          <h2 className="text-sm font-semibold text-slate-100 flex items-center gap-2">
            <TrendingUp className="w-4 h-4 text-emerald-400" />
            <span>Outreach Success Rate & Privacy-Scoped Email Intelligence</span>
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Tracks only app-sent Message-IDs & recipients. Silent failure threshold:{" "}
            <span className="font-mono text-amber-300">{data.outreachDelivery.silentFailureDays} day(s)</span> without reply.
          </p>
        </div>
        <button
          type="button"
          onClick={handleSyncThreads}
          disabled={syncing}
          className="px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-xs font-medium text-white flex items-center gap-1.5 self-start sm:self-auto cursor-pointer disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${syncing ? "animate-spin" : ""}`} />
          <span>{syncing ? "Syncing Threads..." : "Sync & Score Threads"}</span>
        </button>
      </div>

      {/* 5-Card Success & Delivery Metric Ribbon */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        <div className="p-4 rounded-xl bg-[#141720] border border-emerald-500/20 shadow-md">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Outreach Success Rate</span>
            <TrendingUp className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="text-2xl font-bold font-mono text-emerald-400 mt-2">
            {data.outreachDelivery.successRate}%
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            {data.outreachDelivery.positiveRepliesCount} positive / {data.outreachDelivery.trackedThreadsCount || data.outreachDelivery.deliveredCount} tracked
          </div>
        </div>

        <div className="p-4 rounded-xl bg-[#141720] border border-white/[0.07] shadow-md">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Email Delivery Health</span>
            <MailCheck className="w-4 h-4 text-cyan-400" />
          </div>
          <div className="text-2xl font-bold font-mono text-cyan-400 mt-2">
            {data.outreachDelivery.deliveryRate}%
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            {data.outreachDelivery.deliveredCount} delivered • {data.outreachDelivery.bouncedCount} bounced
          </div>
        </div>

        <div className="p-4 rounded-xl bg-[#141720] border border-white/[0.07] shadow-md">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Silent Failures ({data.outreachDelivery.silentFailureDays}d+)</span>
            <AlertTriangle className="w-4 h-4 text-amber-400" />
          </div>
          <div className="text-2xl font-bold font-mono text-amber-400 mt-2">
            {data.outreachDelivery.silentFailedCount}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            No reply or bounce within {data.outreachDelivery.silentFailureDays}d
          </div>
        </div>

        <div className="p-4 rounded-xl bg-[#141720] border border-white/[0.07] shadow-md">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Inbound Replies</span>
            <MessageSquare className="w-4 h-4 text-indigo-400" />
          </div>
          <div className="text-2xl font-bold font-mono text-indigo-400 mt-2">
            {data.outreachDelivery.repliesCount}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            {data.outreachDelivery.responseRate}% response • {data.outreachDelivery.offersCount + data.outreachDelivery.interviewCount} interviews/offers
          </div>
        </div>

        <div className="p-4 rounded-xl bg-[#141720] border border-white/[0.07] shadow-md col-span-2 lg:col-span-1">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Avg AI Thread Score</span>
            <Award className="w-4 h-4 text-pink-400" />
          </div>
          <div className="text-2xl font-bold font-mono text-pink-400 mt-2">
            {data.outreachDelivery.avgThreadScore !== null ? `${data.outreachDelivery.avgThreadScore}/100` : "—"}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            {data.enrichment.withEmail}/{data.enrichment.totalContacts} HR emails enriched
          </div>
        </div>
      </div>

      {/* Grid: Intent Breakdown Pie Chart & Top Engaging Employers */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 p-5 sm:p-6 rounded-xl bg-[#141720] border border-white/[0.07] shadow-xl">
          <h2 className="text-base font-semibold text-slate-100 flex items-center gap-2 mb-1">
            <Sparkles className="w-4 h-4 text-blue-400" />
            Thread Outcome Distribution
          </h2>
          <p className="text-xs text-slate-400 mb-4">
            AI-classified replies, bounces, and silent failures
          </p>

          <div className="h-56 w-full">
            {data.intentsBreakdown.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={data.intentsBreakdown}
                    cx="50%"
                    cy="50%"
                    innerRadius={50}
                    outerRadius={80}
                    paddingAngle={4}
                    dataKey="count"
                    nameKey="intent"
                  >
                    {data.intentsBreakdown.map((entry, index) => (
                      <Cell key={`cell-${index}`} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "#0d0f16",
                      borderColor: "rgba(255,255,255,0.1)",
                      borderRadius: "8px",
                      fontSize: "12px",
                      color: "#f8fafc",
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: "11px", paddingTop: "8px" }} />
                </PieChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-full flex items-center justify-center text-xs text-slate-500 font-mono">
                No inbound emails or tracked outcomes in this range.
              </div>
            )}
          </div>
        </div>

        <div className="lg:col-span-7 p-5 sm:p-6 rounded-xl bg-[#141720] border border-white/[0.07] shadow-xl">
          <h2 className="text-base font-semibold text-slate-100 flex items-center gap-2 mb-1">
            <Building className="w-4 h-4 text-emerald-400" />
            Active Responding Organizations
          </h2>
          <p className="text-xs text-slate-400 mb-4">
            Companies with verified incoming correspondence
          </p>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs font-sans">
              <thead>
                <tr className="border-b border-white/[0.08] text-slate-400 font-mono text-[11px] pb-2">
                  <th className="pb-3 font-semibold">Company</th>
                  <th className="pb-3 font-semibold text-right">Replies</th>
                  <th className="pb-3 font-semibold text-center">Latest Intent</th>
                  <th className="pb-3 font-semibold text-right">Last Received</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.04]">
                {data.topEngagedCompanies.map((c) => (
                  <tr key={c.company} className="hover:bg-white/[0.02] transition-colors">
                    <td className="py-3 pr-3 font-semibold text-slate-200">{c.company}</td>
                    <td className="py-3 px-3 text-right font-mono text-emerald-400 font-bold">{c.replies}</td>
                    <td className="py-3 px-3 text-center">
                      <span className="px-2 py-0.5 rounded text-[10px] font-mono font-medium bg-blue-500/10 text-blue-400 border border-blue-500/20">
                        {c.latestIntent}
                      </span>
                    </td>
                    <td className="py-3 pl-3 text-right font-mono text-slate-400 text-[11px]">
                      {new Date(c.lastReplyDate).toLocaleDateString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {data.topEngagedCompanies.length === 0 && (
            <div className="py-12 text-center text-slate-500 font-mono text-xs">
              No replies received yet. Maintain outbound cadence.
            </div>
          )}
        </div>
      </div>

      {/* Closed-Loop Copy & Resume Effectiveness */}
      {(data.copyEffectiveness?.byArchetype?.length > 0 || data.copyEffectiveness?.byResumeMode?.length > 0) && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="p-5 rounded-xl bg-[#141720] border border-white/[0.07]">
            <h3 className="text-sm font-semibold text-slate-100 mb-3">Success Rate by Copy Archetype</h3>
            <div className="space-y-2">
              {data.copyEffectiveness.byArchetype.map((row) => (
                <div key={row.label} className="flex items-center justify-between text-xs bg-black/30 border border-white/[0.05] rounded-lg px-3 py-2">
                  <span className="font-mono text-slate-200">{row.label}</span>
                  <div className="flex items-center gap-3 font-mono text-[11px]">
                    <span className="text-slate-400">{row.total} sent</span>
                    <span className="text-emerald-400 font-semibold">{row.successRate}% success</span>
                    {row.avgScore !== null && <span className="text-blue-300">Score {row.avgScore}</span>}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="p-5 rounded-xl bg-[#141720] border border-white/[0.07]">
            <h3 className="text-sm font-semibold text-slate-100 mb-3">Success Rate by Resume Attachment</h3>
            <div className="space-y-2">
              {data.copyEffectiveness.byResumeMode.map((row) => (
                <div key={row.label} className="flex items-center justify-between text-xs bg-black/30 border border-white/[0.05] rounded-lg px-3 py-2">
                  <span className="font-mono text-slate-200">{row.label}</span>
                  <div className="flex items-center gap-3 font-mono text-[11px]">
                    <span className="text-slate-400">{row.total} sent</span>
                    <span className="text-emerald-400 font-semibold">{row.successRate}% success</span>
                    {row.avgScore !== null && <span className="text-blue-300">Score {row.avgScore}</span>}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Tracked Threads Drilldown */}
      <div className="p-5 sm:p-6 rounded-xl bg-[#141720] border border-white/[0.07] space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-100">Tracked App-Sent Email Threads</h3>
            <p className="text-xs text-slate-400">Drill into individual succeeded or failed threads in JD History</p>
          </div>
          <div className="flex items-center gap-1 bg-black/30 p-1 rounded-lg border border-white/[0.06] text-xs">
            {(["all", "succeeded", "failed"] as const).map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setThreadFilter(f)}
                className={`px-2.5 py-1 rounded-md capitalize cursor-pointer ${
                  threadFilter === f ? "bg-blue-600 text-white" : "text-slate-400 hover:text-slate-200"
                }`}
              >
                {f}
              </button>
            ))}
          </div>
        </div>

        {filteredThreads.length === 0 ? (
          <p className="text-xs text-slate-500 font-mono py-6 text-center">
            No tracked threads match this filter yet.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-white/[0.08] text-slate-400 font-mono text-[11px]">
                  <th className="pb-2.5">Company / Role</th>
                  <th className="pb-2.5">Recipient</th>
                  <th className="pb-2.5">Status & AI Score</th>
                  <th className="pb-2.5">Diagnosis / Summary</th>
                  <th className="pb-2.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.04]">
                {filteredThreads.map((t) => (
                  <tr key={t._id} className="hover:bg-white/[0.02]">
                    <td className="py-3 pr-3">
                      <p className="font-semibold text-slate-200">{t.company}</p>
                      <p className="text-[11px] text-slate-400 truncate max-w-[200px]">{t.jobTitle}</p>
                    </td>
                    <td className="py-3 px-3 font-mono text-[11px] text-slate-300">{t.toEmail}</td>
                    <td className="py-3 px-3">
                      <EmailThreadBadge
                        status={t.status}
                        outcome={t.outcome}
                        score={t.score}
                        smtpCode={t.smtpCode}
                        compact
                      />
                    </td>
                    <td className="py-3 px-3 text-[11px] text-slate-400 max-w-xs truncate" title={t.summary}>
                      {t.summary || "—"}
                    </td>
                    <td className="py-3 pl-3 text-right">
                      {t.jobId ? (
                        <Link
                          href={`/jd-automation/history/${t.jobId}`}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.08] text-[11px] text-blue-300"
                        >
                          <span>Inspect</span>
                          <ExternalLink size={11} />
                        </Link>
                      ) : (
                        <span className="text-[10px] font-mono text-slate-500">{t.recommendedAction}</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
