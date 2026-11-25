"use client";

import React from "react";
import { Calendar, Download, RefreshCw, BarChart2 } from "lucide-react";

interface AnalyticsHeaderProps {
  range: string;
  setRange: (r: string) => void;
  startDate: string;
  setStartDate: (d: string) => void;
  endDate: string;
  setEndDate: (d: string) => void;
  onRefresh: () => void;
  loading: boolean;
  onExportCsv?: () => void;
}

export default function AnalyticsHeader({
  range,
  setRange,
  startDate,
  setStartDate,
  endDate,
  setEndDate,
  onRefresh,
  loading,
  onExportCsv,
}: AnalyticsHeaderProps) {
  const presets = [
    { id: "7d", label: "Last 7 Days" },
    { id: "14d", label: "14 Days" },
    { id: "30d", label: "30 Days" },
    { id: "90d", label: "90 Days" },
    { id: "all", label: "All Time" },
    { id: "custom", label: "Custom Range" },
  ];

  return (
    <div className="bg-[#141720] border border-white/[0.08] rounded-xl p-4 sm:p-5 shadow-lg flex flex-col md:flex-row md:items-center justify-between gap-4">
      <div className="flex items-center gap-3">
        <div className="w-10 h-10 rounded-lg bg-blue-500/10 border border-blue-500/20 flex items-center justify-center text-blue-400">
          <BarChart2 className="w-5 h-5" />
        </div>
        <div>
          <h1 className="text-lg font-bold text-slate-100 tracking-tight">
            Advanced Intelligence & Analytics Suite
          </h1>
          <p className="text-xs text-slate-400">
            Multi-portal ingestion conversion, company spam detection, and machine efficiency.
          </p>
        </div>
      </div>

      <div className="flex items-center gap-2.5 flex-wrap">
        {/* Preset Range Selector */}
        <div className="flex items-center bg-[#0d0f16] border border-white/[0.08] rounded-lg p-1 text-xs font-mono">
          {presets.map((p) => (
            <button
              key={p.id}
              onClick={() => setRange(p.id)}
              className={`px-2.5 py-1 rounded-md transition-all ${
                range === p.id
                  ? "bg-blue-600 text-white font-medium shadow-sm"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>

        {/* Custom Date Pickers */}
        {range === "custom" && (
          <div className="flex items-center gap-1.5 bg-[#0d0f16] border border-white/[0.08] rounded-lg px-2 py-1 text-xs font-mono text-slate-300">
            <Calendar className="w-3.5 h-3.5 text-slate-400" />
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="bg-transparent text-slate-200 outline-none text-xs"
            />
            <span className="text-slate-500">to</span>
            <input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="bg-transparent text-slate-200 outline-none text-xs"
            />
          </div>
        )}

        {/* Refresh Button */}
        <button
          onClick={onRefresh}
          disabled={loading}
          title="Refresh all metrics"
          className="p-2 rounded-lg bg-white/[0.04] border border-white/[0.08] text-slate-400 hover:text-slate-200 transition-all hover:bg-white/[0.08] disabled:opacity-50"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin text-blue-400" : ""}`} />
        </button>

        {/* CSV Export */}
        {onExportCsv && (
          <button
            onClick={onExportCsv}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/[0.04] border border-white/[0.08] hover:bg-white/[0.08] text-slate-300 text-xs font-medium transition-all"
          >
            <Download className="w-3.5 h-3.5 text-slate-400" />
            <span>Export CSV</span>
          </button>
        )}
      </div>
    </div>
  );
}
