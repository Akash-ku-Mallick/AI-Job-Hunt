"use client";

import React, { useState, useEffect } from "react";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  Cell,
  CartesianGrid,
} from "recharts";
import { Sparkles, Brain, CheckCircle2, AlertTriangle, ShieldCheck } from "lucide-react";
import { AiQualityAnalyticsResponse } from "@/lib/analytics/aggregations";

interface AiQualityAccuracyProps {
  range: string;
  startDate?: string;
  endDate?: string;
}

export default function AiQualityAccuracy({
  range,
  startDate,
  endDate,
}: AiQualityAccuracyProps) {
  const [data, setData] = useState<AiQualityAnalyticsResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);

  useEffect(() => {
    let url = `/api/analytics/ai-quality?range=${range}`;
    if (range === "custom" && startDate && endDate) {
      url += `&startDate=${startDate}&endDate=${endDate}`;
    }
    setLoading(true);
    fetch(url)
      .then((r) => r.json())
      .then((json) => {
        if (json.success && json.data) setData(json.data);
      })
      .catch((err) => console.error("Error loading AI quality analytics:", err))
      .finally(() => setLoading(false));
  }, [range, startDate, endDate]);

  if (loading && !data) {
    return (
      <div className="py-24 text-center text-slate-500 font-mono text-xs">
        Aggregating LLM scoring distributions and candidate alignment...
      </div>
    );
  }

  if (!data) return null;

  return (
    <div className="space-y-6">
      {/* 4-Card Summary */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="p-4 rounded-xl bg-[#141720] border border-white/[0.07] shadow-md">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Evaluated Listings</span>
            <Brain className="w-4 h-4 text-purple-400" />
          </div>
          <div className="text-2xl font-bold font-mono text-slate-100 mt-2">
            {data.totalEvaluated.toLocaleString()}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            Evaluated by Groq / Ollama models
          </div>
        </div>

        <div className="p-4 rounded-xl bg-[#141720] border border-white/[0.07] shadow-md">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Mean Match Score</span>
            <Sparkles className="w-4 h-4 text-blue-400" />
          </div>
          <div className="text-2xl font-bold font-mono text-blue-400 mt-2">
            {data.avgScore}%
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            Average profile affinity
          </div>
        </div>

        <div className="p-4 rounded-xl bg-[#141720] border border-white/[0.07] shadow-md">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Human Agreement</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="text-2xl font-bold font-mono text-emerald-400 mt-2">
            {data.humanAgreement.aiHighUserApproved}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            High AI score verified by user
          </div>
        </div>

        <div className="p-4 rounded-xl bg-[#141720] border border-white/[0.07] shadow-md">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Candidate Disagreement</span>
            <AlertTriangle className="w-4 h-4 text-amber-400" />
          </div>
          <div className="text-2xl font-bold font-mono text-amber-400 mt-2">
            {data.humanAgreement.disagreementRate}%
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            {data.humanAgreement.aiHighUserRejected} false positives (Score ≥ 80 rejected)
          </div>
        </div>
      </div>

      {/* Match Score Distribution Histogram */}
      <div className="p-5 sm:p-6 rounded-xl bg-[#141720] border border-white/[0.07] shadow-xl">
        <h2 className="text-base font-semibold text-slate-100 mb-1">
          AI Match Score Distribution (Histogram)
        </h2>
        <p className="text-xs text-slate-400 mb-6">
          Volume distribution across match tiers from low relevance to exceptional fit
        </p>

        <div className="h-64 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={data.scoreHistogram}
              margin={{ top: 10, right: 10, left: -20, bottom: 0 }}
            >
              <CartesianGrid strokeDasharray="3 3" stroke="#ffffff10" />
              <XAxis dataKey="range" stroke="#64748b" fontSize={11} tickLine={false} />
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
              <Bar dataKey="count" radius={[6, 6, 0, 0]} name="Jobs Count">
                {data.scoreHistogram.map((entry, index) => (
                  <Cell key={`cell-${index}`} fill={entry.color} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>

        {/* Legend Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-4 pt-4 border-t border-white/[0.05]">
          {data.scoreHistogram.map((item) => (
            <div key={item.bucket} className="flex items-center gap-2">
              <span
                className="w-2.5 h-2.5 rounded-full flex-shrink-0"
                style={{ backgroundColor: item.color }}
              />
              <div>
                <div className="text-xs font-semibold text-slate-200">
                  {item.bucket} ({item.range})
                </div>
                <div className="text-[11px] text-slate-400 font-mono">
                  {item.count} jobs ({item.percentage}%)
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
