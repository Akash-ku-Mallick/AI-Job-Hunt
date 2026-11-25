"use client";

import React, { useState, useEffect } from "react";
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  Legend,
} from "recharts";
import { Globe, Award, AlertCircle, ArrowUpRight, CheckCircle2, ShieldAlert } from "lucide-react";
import { PortalAnalyticsResponse } from "@/lib/analytics/aggregations";

interface PortalPerformanceGridProps {
  range: string;
  startDate?: string;
  endDate?: string;
}

export default function PortalPerformanceGrid({
  range,
  startDate,
  endDate,
}: PortalPerformanceGridProps) {
  const [data, setData] = useState<PortalAnalyticsResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);

  useEffect(() => {
    let url = `/api/analytics/portals?range=${range}`;
    if (range === "custom" && startDate && endDate) {
      url += `&startDate=${startDate}&endDate=${endDate}`;
    }
    setLoading(true);
    fetch(url)
      .then((r) => r.json())
      .then((json) => {
        if (json.success && json.data) setData(json.data);
      })
      .catch((err) => console.error("Error loading portals analytics:", err))
      .finally(() => setLoading(false));
  }, [range, startDate, endDate]);

  if (loading && !data) {
    return (
      <div className="py-24 text-center text-slate-500 font-mono text-xs">
        Analyzing multi-portal ingestion and CQI metrics...
      </div>
    );
  }

  if (!data) return null;

  return (
    <div className="space-y-6">
      {/* Top Explanation Banner */}
      <div className="p-4 rounded-xl bg-[#141720] border border-white/[0.07] flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
        <div>
          <span className="font-semibold text-slate-200">
            Composite Quality Index (CQI) Formulation:
          </span>{" "}
          <span className="text-slate-400 font-mono">
            CQI = (0.4 × Qualification Rate) + (0.3 × Outreach Coverage) + (0.3 × Retention Rate)
          </span>
        </div>
        <div className="text-[11px] text-slate-500 font-mono">
          Distinguishes high-volume spam portals from high-conversion sources
        </div>
      </div>

      {/* CQI Portal Leaderboard Table */}
      <div className="p-5 sm:p-6 rounded-xl bg-[#141720] border border-white/[0.07] shadow-xl overflow-hidden">
        <h2 className="text-base font-semibold text-slate-100 flex items-center gap-2 mb-4">
          <Globe className="w-4 h-4 text-blue-400" />
          Portal Performance & Composite Quality Index (CQI)
        </h2>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs font-sans">
            <thead>
              <tr className="border-b border-white/[0.08] text-slate-400 font-mono text-[11px] pb-2">
                <th className="pb-3 font-semibold">Portal Source</th>
                <th className="pb-3 font-semibold text-right">Ingested</th>
                <th className="pb-3 font-semibold text-right">Qualified</th>
                <th className="pb-3 font-semibold text-right">Qual Rate</th>
                <th className="pb-3 font-semibold text-right">Candidate Rejections</th>
                <th className="pb-3 font-semibold text-right">Outreach Sent</th>
                <th className="pb-3 font-semibold text-right">Avg Score</th>
                <th className="pb-3 font-semibold text-center">CQI Score</th>
                <th className="pb-3 font-semibold">Recommendation</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.04]">
              {data.portals.map((p) => {
                const cqiBadgeClass =
                  p.cqiScore >= 75
                    ? "bg-emerald-500/10 text-emerald-400 border-emerald-500/20"
                    : p.cqiScore >= 55
                    ? "bg-blue-500/10 text-blue-400 border-blue-500/20"
                    : "bg-amber-500/10 text-amber-400 border-amber-500/20";

                return (
                  <tr key={p.source} className="hover:bg-white/[0.02] transition-colors">
                    <td className="py-3.5 pr-3">
                      <div className="flex items-center gap-2">
                        <span
                          className="w-2.5 h-2.5 rounded-full flex-shrink-0"
                          style={{ backgroundColor: p.color }}
                        />
                        <span className="font-semibold text-slate-200">
                          {p.displayName}
                        </span>
                      </div>
                    </td>
                    <td className="py-3.5 px-3 text-right font-mono text-slate-300">
                      {p.ingestedCount.toLocaleString()}
                    </td>
                    <td className="py-3.5 px-3 text-right font-mono text-emerald-400 font-medium">
                      {p.qualifiedCount}
                    </td>
                    <td className="py-3.5 px-3 text-right font-mono text-slate-200">
                      {p.qualificationRate}%
                    </td>
                    <td className="py-3.5 px-3 text-right font-mono text-amber-400">
                      {p.candidateRejectedCount} ({p.rejectionRate}%)
                    </td>
                    <td className="py-3.5 px-3 text-right font-mono text-indigo-400">
                      {p.outreachCount} ({p.outreachCoverage}%)
                    </td>
                    <td className="py-3.5 px-3 text-right font-mono text-blue-400">
                      {p.avgScore}%
                    </td>
                    <td className="py-3.5 px-3 text-center">
                      <span
                        className={`inline-block px-2.5 py-1 rounded-md text-xs font-mono font-bold border ${cqiBadgeClass}`}
                      >
                        {p.cqiScore}/100
                      </span>
                    </td>
                    <td className="py-3.5 pl-3 text-slate-400 text-[11px] max-w-xs">
                      {p.recommendation}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Stacked Daily Ingestion Area Chart */}
      <div className="p-5 sm:p-6 rounded-xl bg-[#141720] border border-white/[0.07] shadow-xl">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h2 className="text-base font-semibold text-slate-100">
              Daily Portal Volume Trends
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Comparative volume breakdown over time
            </p>
          </div>
        </div>

        <div className="h-64 w-full">
          {data.dailyByPortal.length > 0 ? (
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart
                data={data.dailyByPortal}
                margin={{ top: 10, right: 10, left: -20, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#ffffff10" />
                <XAxis dataKey="date" stroke="#64748b" fontSize={11} tickLine={false} />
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
                <Legend wrapperStyle={{ fontSize: "12px", paddingTop: "8px" }} />
                <Area
                  type="monotone"
                  dataKey="indeed"
                  stackId="1"
                  stroke="#2164f3"
                  fill="#2164f3"
                  fillOpacity={0.6}
                  name="Indeed"
                />
                <Area
                  type="monotone"
                  dataKey="linkedin"
                  stackId="1"
                  stroke="#0a66c2"
                  fill="#0a66c2"
                  fillOpacity={0.6}
                  name="LinkedIn"
                />
                <Area
                  type="monotone"
                  dataKey="naukri"
                  stackId="1"
                  stroke="#275df5"
                  fill="#275df5"
                  fillOpacity={0.6}
                  name="Naukri"
                />
                <Area
                  type="monotone"
                  dataKey="hirist"
                  stackId="1"
                  stroke="#00bfa5"
                  fill="#00bfa5"
                  fillOpacity={0.6}
                  name="Hirist"
                />
              </AreaChart>
            </ResponsiveContainer>
          ) : (
            <div className="h-full flex items-center justify-center text-xs text-slate-500 font-mono">
              No daily breakdown recorded for this range.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
