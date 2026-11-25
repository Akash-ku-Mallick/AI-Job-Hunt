"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import {
  BarChart3,
  TrendingUp,
  Cpu,
  Layers,
  ArrowRight,
  ShieldCheck,
  Send,
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
  Clock,
  Sparkles,
} from "lucide-react";
import { OverviewAnalyticsResponse } from "@/lib/analytics/aggregations";

export default function AnalyticsOverviewWidget() {
  const [range, setRange] = useState<string>("30d");
  const [data, setData] = useState<OverviewAnalyticsResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const fetchOverview = async (r: string) => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/analytics/overview?range=${r}`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json();
      if (json.success && json.data) {
        setData(json.data);
      } else {
        throw new Error(json.error || "Failed to load telemetry");
      }
    } catch (err: any) {
      console.error("Failed to load analytics overview:", err);
      setError(err.message || "Failed to load telemetry");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchOverview(range);
  }, [range]);

  return (
    <section className="bg-[#141720] border border-white/[0.08] rounded-xl p-5 sm:p-6 shadow-xl relative transition-all duration-200">
      {/* Header Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-white/[0.07] relative z-10">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-lg bg-blue-500/10 border border-blue-500/20 flex items-center justify-center text-blue-400">
            <BarChart3 className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-base font-semibold text-slate-100 tracking-tight">
                Pipeline Telemetry & Analytics
              </h2>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-medium font-mono rounded bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                Live Ingestion
              </span>
            </div>
            <p className="text-xs text-slate-400 mt-0.5">
              Multi-source yield, candidate quality conversions, and machine efficiency.
            </p>
          </div>
        </div>

        {/* Action Controls */}
        <div className="flex items-center gap-2.5 flex-wrap">
          {/* Preset Buttons */}
          <div className="flex items-center bg-[#0d0f16] border border-white/[0.08] rounded-lg p-0.5 text-xs font-mono">
            {(["7d", "14d", "30d", "all"] as const).map((p) => (
              <button
                key={p}
                onClick={() => setRange(p)}
                className={`px-2.5 py-1 rounded-md transition-all ${
                  range === p
                    ? "bg-blue-600 text-white font-medium shadow-sm"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                {p === "all" ? "All Time" : p.toUpperCase()}
              </button>
            ))}
          </div>

          {/* Refresh Button */}
          <button
            onClick={() => fetchOverview(range)}
            disabled={loading}
            title="Refresh analytics telemetry"
            className="p-1.5 rounded-lg bg-white/[0.04] border border-white/[0.08] text-slate-400 hover:text-slate-200 transition-all hover:bg-white/[0.08] disabled:opacity-50"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin text-blue-400" : ""}`} />
          </button>

          {/* Link to Dedicated Analytics Page */}
          <Link
            href="/analytics"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium transition-colors shadow-sm group"
          >
            <span>Open Analytics Suite</span>
            <ArrowRight className="w-3.5 h-3.5 transition-transform group-hover:translate-x-0.5" />
          </Link>
        </div>
      </div>

      {/* Loading Skeleton */}
      {loading && !data && (
        <div className="py-12 flex flex-col items-center justify-center gap-3 text-slate-500">
          <RefreshCw className="w-6 h-6 animate-spin text-blue-400" />
          <span className="text-xs font-mono">Aggregating live telemetry...</span>
        </div>
      )}

      {/* Error state */}
      {error && !loading && (
        <div className="p-4 my-4 bg-rose-500/10 border border-rose-500/20 rounded-lg text-rose-300 text-xs flex items-center justify-between">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-rose-400 flex-shrink-0" />
            <span>{error}</span>
          </div>
          <button
            onClick={() => fetchOverview(range)}
            className="px-2 py-1 rounded bg-rose-500/20 hover:bg-rose-500/30 text-[11px] font-mono text-rose-200"
          >
            Retry
          </button>
        </div>
      )}

      {/* Data Visualizations */}
      {data && (
        <div className="space-y-5 pt-5">
          {/* 5-Column KPI Ribbon */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
            {/* KPI 1: Ingested */}
            <div className="p-3.5 rounded-lg bg-[#0d0f16]/80 border border-white/[0.05] relative overflow-hidden group">
              <div className="text-[11px] font-medium text-slate-400 flex items-center justify-between">
                <span>Total Ingested</span>
                <Layers className="w-3.5 h-3.5 text-blue-400" />
              </div>
              <div className="text-xl font-bold font-mono text-slate-100 mt-1">
                {data.kpis.ingestedCount.toLocaleString()}
              </div>
              <div className="text-[10px] text-slate-500 mt-0.5 font-mono">
                {data.kpis.activeCount} active in queue
              </div>
            </div>

            {/* KPI 2: Qualification Rate */}
            <div className="p-3.5 rounded-lg bg-[#0d0f16]/80 border border-white/[0.05] relative overflow-hidden group">
              <div className="text-[11px] font-medium text-slate-400 flex items-center justify-between">
                <span>Qualification Rate</span>
                <TrendingUp className="w-3.5 h-3.5 text-emerald-400" />
              </div>
              <div className="text-xl font-bold font-mono text-emerald-400 mt-1">
                {data.kpis.qualificationRate}%
              </div>
              <div className="text-[10px] text-slate-500 mt-0.5 font-mono">
                {data.kpis.qualifiedCount} matched (Score ≥ 70)
              </div>
            </div>

            {/* KPI 3: Rejection Rate */}
            <div className="p-3.5 rounded-lg bg-[#0d0f16]/80 border border-white/[0.05] relative overflow-hidden group">
              <div className="text-[11px] font-medium text-slate-400 flex items-center justify-between">
                <span>Candidate Rejection</span>
                <ShieldCheck className="w-3.5 h-3.5 text-amber-400" />
              </div>
              <div className="text-xl font-bold font-mono text-amber-400 mt-1">
                {data.kpis.candidateRejectionRate}%
              </div>
              <div className="text-[10px] text-slate-500 mt-0.5 font-mono">
                {data.kpis.candidateRejectedCount} user rejections
              </div>
            </div>

            {/* KPI 4: Outreach Coverage */}
            <div className="p-3.5 rounded-lg bg-[#0d0f16]/80 border border-white/[0.05] relative overflow-hidden group">
              <div className="text-[11px] font-medium text-slate-400 flex items-center justify-between">
                <span>Outreach Coverage</span>
                <Send className="w-3.5 h-3.5 text-indigo-400" />
              </div>
              <div className="text-xl font-bold font-mono text-indigo-400 mt-1">
                {data.kpis.outreachCoverage}%
              </div>
              <div className="text-[10px] text-slate-500 mt-0.5 font-mono">
                {data.kpis.outreachSentCount} sent of {data.kpis.qualifiedCount} qual
              </div>
            </div>

            {/* KPI 5: Scraper Yield */}
            <div className="p-3.5 rounded-lg bg-[#0d0f16]/80 border border-white/[0.05] relative overflow-hidden group col-span-2 sm:col-span-1">
              <div className="text-[11px] font-medium text-slate-400 flex items-center justify-between">
                <span>Scraper Yield</span>
                <Cpu className="w-3.5 h-3.5 text-purple-400" />
              </div>
              <div className="text-xl font-bold font-mono text-purple-400 mt-1">
                {data.machineEfficiency.scrapedYieldRatio}{" "}
                <span className="text-xs text-slate-400 font-normal">jobs/m</span>
              </div>
              <div className="text-[10px] text-slate-500 mt-0.5 font-mono">
                ~{data.machineEfficiency.avgSecondsPerJob}s per raw listing
              </div>
            </div>
          </div>

          {/* Dual Visual Section: Source Distribution & 7-Stage Funnel */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 pt-1">
            {/* Left Column: Source Volume Distribution (5 cols) */}
            <div className="lg:col-span-5 p-4 rounded-lg bg-[#0d0f16]/70 border border-white/[0.05] flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between mb-2.5">
                  <span className="text-xs font-semibold text-slate-200">
                    Source Ingestion Volume
                  </span>
                  <span className="text-[11px] text-slate-500 font-mono">
                    {data.portalShare.length} Active Portals
                  </span>
                </div>

                {/* Segmented Stack Bar */}
                <div className="w-full h-3 rounded-full overflow-hidden bg-slate-800 flex mb-3">
                  {data.portalShare.map((p) => (
                    <div
                      key={p.source}
                      style={{
                        width: `${Math.max(p.percentage, 3)}%`,
                        backgroundColor: p.color,
                      }}
                      title={`${p.displayName}: ${p.count} jobs (${p.percentage}%)`}
                      className="h-full transition-all duration-500 hover:opacity-80"
                    />
                  ))}
                </div>

                {/* Source Breakdown Table / List */}
                <div className="space-y-2 mt-3">
                  {data.portalShare.map((portal) => (
                    <div
                      key={portal.source}
                      className="flex items-center justify-between text-xs py-1 border-b border-white/[0.03] last:border-0"
                    >
                      <div className="flex items-center gap-2">
                        <span
                          className="w-2.5 h-2.5 rounded-full flex-shrink-0"
                          style={{ backgroundColor: portal.color }}
                        />
                        <span className="font-medium text-slate-200">
                          {portal.displayName}
                        </span>
                      </div>
                      <div className="flex items-center gap-3 font-mono text-[11px]">
                        <span className="text-slate-400">
                          {portal.count} jobs ({portal.percentage}%)
                        </span>
                        <span className="text-slate-500">|</span>
                        <span className="text-emerald-400">
                          {portal.qualifiedCount} qual
                        </span>
                        <span className="text-slate-500">|</span>
                        <span className="text-blue-400">
                          Score: {portal.avgScore}%
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Machine Telemetry Footer */}
              <div className="mt-4 pt-3 border-t border-white/[0.05] flex items-center justify-between text-[11px] text-slate-400 font-mono">
                <span className="flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5 text-slate-500" />
                  Wall-clock time: {data.machineEfficiency.wallClockMinutes}m
                </span>
                <span className="text-slate-500">
                  {data.machineEfficiency.totalRuns} pipeline runs
                </span>
              </div>
            </div>

            {/* Right Column: 7-Stage Lifecycle Funnel Preview (7 cols) */}
            <div className="lg:col-span-7 p-4 rounded-lg bg-[#0d0f16]/70 border border-white/[0.05]">
              <div className="flex items-center justify-between mb-3">
                <div className="flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-blue-400" />
                  <span className="text-xs font-semibold text-slate-200">
                    Candidate Lifecycle Funnel
                  </span>
                </div>
                <span className="text-[11px] text-slate-400 font-mono">
                  Ingested → Offers ({data.kpis.responseRate}% reply rate)
                </span>
              </div>

              {/* Stepped Funnel Bars */}
              <div className="space-y-2">
                {data.funnel.map((stage, idx) => (
                  <div key={stage.stage} className="text-xs">
                    <div className="flex items-center justify-between mb-1">
                      <span className="text-slate-300 font-medium text-[11px]">
                        {stage.label}
                      </span>
                      <div className="flex items-center gap-2 font-mono text-[11px]">
                        <span className="text-slate-200 font-semibold">
                          {stage.count.toLocaleString()}
                        </span>
                        <span className="text-slate-500">
                          ({stage.overallPercentage}% of total)
                        </span>
                        {idx > 0 && (
                          <span
                            className={`text-[10px] px-1.5 py-0.2 rounded ${
                              stage.conversionFromPrevious >= 70
                                ? "text-emerald-400 bg-emerald-500/10"
                                : stage.conversionFromPrevious >= 40
                                ? "text-blue-400 bg-blue-500/10"
                                : "text-amber-400 bg-amber-500/10"
                            }`}
                          >
                            {stage.conversionFromPrevious}% conv
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="w-full h-2 rounded-full bg-slate-800/80 overflow-hidden">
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

              {/* Bottom Operational Note */}
              <div className="mt-3.5 pt-2.5 border-t border-white/[0.05] flex items-center justify-between text-[11px] text-slate-500 font-mono">
                <span>
                  {data.kpis.operationalDeletedCount} administrative feed cleanups excluded from rejections
                </span>
                <span className="text-emerald-400 font-medium">
                  {data.kpis.offersCount} confirmed offers / invites
                </span>
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
