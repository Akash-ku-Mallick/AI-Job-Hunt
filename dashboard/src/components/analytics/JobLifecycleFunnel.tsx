"use client";

import React from "react";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  AreaChart,
  Area,
  CartesianGrid,
} from "recharts";
import {
  ArrowDownRight,
  Sparkles,
  Info,
  CheckCircle2,
  TrendingUp,
  Layers,
  Send,
  Award,
} from "lucide-react";
import { OverviewAnalyticsResponse } from "@/lib/analytics/aggregations";

interface JobLifecycleFunnelProps {
  data: OverviewAnalyticsResponse | null;
  loading: boolean;
}

export default function JobLifecycleFunnel({ data, loading }: JobLifecycleFunnelProps) {
  if (loading && !data) {
    return (
      <div className="py-24 text-center text-slate-500 font-mono text-xs">
        Loading lifecycle funnel analytics...
      </div>
    );
  }

  if (!data) return null;

  const funnelChartData = data.funnel.map((item) => ({
    name: item.label.split(". ")[1] || item.label,
    count: item.count,
    percentage: item.overallPercentage,
    conversion: item.conversionFromPrevious,
    fill: item.color,
  }));

  return (
    <div className="space-y-6">
      {/* Overview Metric Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="p-4 rounded-xl bg-[#141720] border border-white/[0.07] shadow-md">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Overall Ingestion</span>
            <Layers className="w-4 h-4 text-blue-400" />
          </div>
          <div className="text-2xl font-bold font-mono text-slate-100 mt-2">
            {data.kpis.ingestedCount.toLocaleString()}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            Across {data.portalShare.length} active portal sources
          </div>
        </div>

        <div className="p-4 rounded-xl bg-[#141720] border border-white/[0.07] shadow-md">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>AI Qualification Yield</span>
            <Sparkles className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="text-2xl font-bold font-mono text-emerald-400 mt-2">
            {data.kpis.qualificationRate}%
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            {data.kpis.qualifiedCount} jobs scored ≥ 70% match
          </div>
        </div>

        <div className="p-4 rounded-xl bg-[#141720] border border-white/[0.07] shadow-md">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Outreach Coverage</span>
            <Send className="w-4 h-4 text-indigo-400" />
          </div>
          <div className="text-2xl font-bold font-mono text-indigo-400 mt-2">
            {data.kpis.outreachCoverage}%
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            {data.kpis.outreachSentCount} sent of {data.kpis.qualifiedCount} qualified
          </div>
        </div>

        <div className="p-4 rounded-xl bg-[#141720] border border-white/[0.07] shadow-md">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Recruiter Response Rate</span>
            <Award className="w-4 h-4 text-pink-400" />
          </div>
          <div className="text-2xl font-bold font-mono text-pink-400 mt-2">
            {data.kpis.responseRate}%
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            {data.kpis.repliesCount} replies • {data.kpis.offersCount} offers/invites
          </div>
        </div>
      </div>

      {/* Main Funnel Visualization */}
      <div className="p-5 sm:p-6 rounded-xl bg-[#141720] border border-white/[0.07] shadow-xl">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-6">
          <div>
            <h2 className="text-base font-semibold text-slate-100 flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-blue-400" />
              7-Stage End-to-End Candidate Funnel
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Tracks the journey from scraped internet listings through AI scoring, HR enrichment, and final interview offers.
            </p>
          </div>
          <div className="flex items-center gap-2 text-xs font-mono text-slate-400 bg-[#0d0f16] px-3 py-1.5 rounded-lg border border-white/[0.05]">
            <Info className="w-3.5 h-3.5 text-blue-400" />
            <span>Conversion rates use stage-specific denominators</span>
          </div>
        </div>

        {/* Funnel Stepped Grid */}
        <div className="space-y-3.5">
          {data.funnel.map((stage, idx) => (
            <div
              key={stage.stage}
              className="p-3.5 rounded-lg bg-[#0d0f16]/80 border border-white/[0.05] hover:border-white/[0.1] transition-all"
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-2">
                <div className="flex items-center gap-2.5">
                  <span
                    className="w-3 h-3 rounded-full flex-shrink-0"
                    style={{ backgroundColor: stage.color }}
                  />
                  <span className="text-xs font-semibold text-slate-200">
                    {stage.label}
                  </span>
                </div>

                <div className="flex items-center gap-3 font-mono text-xs">
                  <span className="text-slate-100 font-bold text-sm">
                    {stage.count.toLocaleString()}
                  </span>
                  <span className="text-slate-500 text-[11px]">
                    ({stage.overallPercentage}% of total)
                  </span>
                  {idx > 0 && (
                    <span
                      className={`text-[11px] px-2 py-0.5 rounded font-medium ${
                        stage.conversionFromPrevious >= 70
                          ? "bg-emerald-500/10 text-emerald-400 border border-emerald-500/20"
                          : stage.conversionFromPrevious >= 40
                          ? "bg-blue-500/10 text-blue-400 border border-blue-500/20"
                          : "bg-amber-500/10 text-amber-400 border border-amber-500/20"
                      }`}
                    >
                      {stage.conversionFromPrevious}% from stage {idx}
                    </span>
                  )}
                </div>
              </div>

              {/* Progress Bar */}
              <div className="w-full h-3 rounded-full bg-slate-800/90 overflow-hidden">
                <div
                  className="h-full rounded-full transition-all duration-700"
                  style={{
                    width: `${Math.max(stage.overallPercentage, 2)}%`,
                    backgroundColor: stage.color,
                  }}
                />
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Daily Ingestion & Conversion Trend Line / Area Chart */}
      <div className="p-5 sm:p-6 rounded-xl bg-[#141720] border border-white/[0.07] shadow-xl">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h2 className="text-base font-semibold text-slate-100">
              Daily Ingestion, Qualification & Outreach Velocity
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Historical activity over selected range ({data.dateRange.label})
            </p>
          </div>
          <div className="flex items-center gap-4 text-xs font-mono">
            <div className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-blue-500" />
              <span className="text-slate-300">Total Scraped</span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
              <span className="text-slate-300">Qualified</span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-amber-500" />
              <span className="text-slate-300">Outreach Sent</span>
            </div>
          </div>
        </div>

        <div className="h-64 w-full">
          {data.dailyTrend.length > 0 ? (
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart
                data={data.dailyTrend}
                margin={{ top: 10, right: 10, left: -20, bottom: 0 }}
              >
                <defs>
                  <linearGradient id="colorTotal" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#3b82f6" stopOpacity={0.4} />
                    <stop offset="95%" stopColor="#3b82f6" stopOpacity={0.0} />
                  </linearGradient>
                  <linearGradient id="colorQual" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#10b981" stopOpacity={0.4} />
                    <stop offset="95%" stopColor="#10b981" stopOpacity={0.0} />
                  </linearGradient>
                  <linearGradient id="colorOutreach" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#f59e0b" stopOpacity={0.4} />
                    <stop offset="95%" stopColor="#f59e0b" stopOpacity={0.0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#ffffff10" />
                <XAxis
                  dataKey="date"
                  stroke="#64748b"
                  fontSize={11}
                  tickLine={false}
                />
                <YAxis stroke="#64748b" fontSize={11} tickLine={false} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: "#0d0f16",
                    borderColor: "rgba(255,255,255,0.1)",
                    borderRadius: "8px",
                    fontSize: "12px",
                    color: "#f8fafc",
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="total"
                  stroke="#3b82f6"
                  strokeWidth={2}
                  fillOpacity={1}
                  fill="url(#colorTotal)"
                  name="Total Ingested"
                />
                <Area
                  type="monotone"
                  dataKey="qualified"
                  stroke="#10b981"
                  strokeWidth={2}
                  fillOpacity={1}
                  fill="url(#colorQual)"
                  name="Qualified"
                />
                <Area
                  type="monotone"
                  dataKey="outreach"
                  stroke="#f59e0b"
                  strokeWidth={2}
                  fillOpacity={1}
                  fill="url(#colorOutreach)"
                  name="Outreach Sent"
                />
              </AreaChart>
            </ResponsiveContainer>
          ) : (
            <div className="h-full flex items-center justify-center text-xs text-slate-500 font-mono">
              No trend data recorded in this range.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
