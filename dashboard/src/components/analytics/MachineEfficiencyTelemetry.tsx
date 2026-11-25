"use client";

import React, { useState, useEffect } from "react";
import {
  Cpu,
  Clock,
  Gauge,
  CheckCircle2,
  AlertTriangle,
  Layers,
  Zap,
  Server,
  Terminal,
} from "lucide-react";
import { EfficiencyAnalyticsResponse } from "@/lib/analytics/aggregations";

interface MachineEfficiencyTelemetryProps {
  range: string;
  startDate?: string;
  endDate?: string;
}

export default function MachineEfficiencyTelemetry({
  range,
  startDate,
  endDate,
}: MachineEfficiencyTelemetryProps) {
  const [data, setData] = useState<EfficiencyAnalyticsResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);

  useEffect(() => {
    let url = `/api/analytics/efficiency?range=${range}`;
    if (range === "custom" && startDate && endDate) {
      url += `&startDate=${startDate}&endDate=${endDate}`;
    }
    setLoading(true);
    fetch(url)
      .then((r) => r.json())
      .then((json) => {
        if (json.success && json.data) setData(json.data);
      })
      .catch((err) => console.error("Error loading efficiency analytics:", err))
      .finally(() => setLoading(false));
  }, [range, startDate, endDate]);

  if (loading && !data) {
    return (
      <div className="py-24 text-center text-slate-500 font-mono text-xs">
        Calculating scraper thread concurrency and throughput benchmarks...
      </div>
    );
  }

  if (!data) return null;

  return (
    <div className="space-y-6">
      {/* 4-Card Machine Metrics */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="p-4 rounded-xl bg-[#141720] border border-white/[0.07] shadow-md">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Wall-Clock Time</span>
            <Clock className="w-4 h-4 text-blue-400" />
          </div>
          <div className="text-2xl font-bold font-mono text-slate-100 mt-2">
            {data.summary.wallClockMinutes}{" "}
            <span className="text-xs text-slate-400 font-normal">min</span>
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            {data.summary.cumulativeActiveMinutes}m cumulative worker CPU
          </div>
        </div>

        <div className="p-4 rounded-xl bg-[#141720] border border-white/[0.07] shadow-md">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Throughput Speed</span>
            <Gauge className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="text-2xl font-bold font-mono text-emerald-400 mt-2">
            {data.summary.scrapedYieldRatio}{" "}
            <span className="text-xs text-slate-400 font-normal">jobs/min</span>
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            ~{data.summary.avgSecondsPerJob}s extraction per raw posting
          </div>
        </div>

        <div className="p-4 rounded-xl bg-[#141720] border border-white/[0.07] shadow-md">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Scraper Runs Executed</span>
            <Server className="w-4 h-4 text-purple-400" />
          </div>
          <div className="text-2xl font-bold font-mono text-purple-400 mt-2">
            {data.summary.totalRuns}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            {data.summary.successRate}% successful pipeline completions
          </div>
        </div>

        <div className="p-4 rounded-xl bg-[#141720] border border-white/[0.07] shadow-md">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Raw Opportunities Harvested</span>
            <Zap className="w-4 h-4 text-amber-400" />
          </div>
          <div className="text-2xl font-bold font-mono text-amber-400 mt-2">
            {data.summary.rawScraped.toLocaleString()}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            Processed through 2-Tier filtering
          </div>
        </div>
      </div>

      {/* Provider Speed Comparison Grid */}
      <div className="p-5 sm:p-6 rounded-xl bg-[#141720] border border-white/[0.07] shadow-xl">
        <h2 className="text-base font-semibold text-slate-100 mb-1">
          Scraper Provider Throughput Benchmark
        </h2>
        <p className="text-xs text-slate-400 mb-4">
          Harvest rate comparison across enabled portal connectors
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {data.providerThroughput.map((p) => (
            <div
              key={p.source}
              className="p-4 rounded-lg bg-[#0d0f16] border border-white/[0.05]"
            >
              <div className="flex items-center justify-between">
                <span className="font-semibold text-slate-200 text-xs">
                  {p.displayName}
                </span>
                <span
                  className="w-2.5 h-2.5 rounded-full"
                  style={{ backgroundColor: p.color }}
                />
              </div>

              <div className="text-xl font-bold font-mono text-slate-100 mt-2">
                {p.speedJobsPerMin}{" "}
                <span className="text-xs text-slate-400 font-normal">jobs/min</span>
              </div>

              <div className="text-[11px] text-slate-500 font-mono mt-1">
                {p.jobsScraped} jobs harvested in ~{p.estimatedMinutes}m
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Recent Pipeline Runs Table */}
      <div className="p-5 sm:p-6 rounded-xl bg-[#141720] border border-white/[0.07] shadow-xl">
        <h2 className="text-base font-semibold text-slate-100 flex items-center gap-2 mb-4">
          <Terminal className="w-4 h-4 text-blue-400" />
          Scraper Execution Run Telemetry
        </h2>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs font-sans">
            <thead>
              <tr className="border-b border-white/[0.08] text-slate-400 font-mono text-[11px] pb-2">
                <th className="pb-3 font-semibold">Started At</th>
                <th className="pb-3 font-semibold">Sources</th>
                <th className="pb-3 font-semibold text-right">Duration</th>
                <th className="pb-3 font-semibold text-right">Raw Scraped</th>
                <th className="pb-3 font-semibold text-right">Qualified</th>
                <th className="pb-3 font-semibold text-center">Trigger</th>
                <th className="pb-3 font-semibold text-center">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.04]">
              {data.runsHistory.map((run) => (
                <tr key={run.runId} className="hover:bg-white/[0.02] transition-colors">
                  <td className="py-3 pr-3 font-mono text-slate-300">
                    {new Date(run.startedAt).toLocaleString()}
                  </td>
                  <td className="py-3 px-3">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {run.sources.map((s) => (
                        <span
                          key={s}
                          className="px-2 py-0.5 rounded text-[10px] font-mono bg-white/[0.04] text-slate-300 border border-white/[0.08]"
                        >
                          {s}
                        </span>
                      ))}
                    </div>
                  </td>
                  <td className="py-3 px-3 text-right font-mono text-slate-300">
                    {run.durationMinutes} min
                  </td>
                  <td className="py-3 px-3 text-right font-mono text-blue-400 font-bold">
                    {run.scraped}
                  </td>
                  <td className="py-3 px-3 text-right font-mono text-emerald-400 font-bold">
                    {run.qualified}
                  </td>
                  <td className="py-3 px-3 text-center">
                    <span className="text-[10px] font-mono text-slate-400">
                      {run.trigger}
                    </span>
                  </td>
                  <td className="py-3 pl-3 text-center">
                    <span className="inline-flex items-center gap-1 text-[11px] font-mono text-emerald-400">
                      <CheckCircle2 className="w-3 h-3" />
                      {run.status}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
