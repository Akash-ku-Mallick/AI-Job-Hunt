"use client";

import React, { useState, useEffect } from "react";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  Legend,
  CartesianGrid,
} from "recharts";
import { Calendar, Activity, Zap, CheckCircle2, XCircle, Send } from "lucide-react";
import { UserActivityAnalyticsResponse } from "@/lib/analytics/aggregations";

interface UserActivityHeatmapProps {
  range: string;
  startDate?: string;
  endDate?: string;
}

export default function UserActivityHeatmap({
  range,
  startDate,
  endDate,
}: UserActivityHeatmapProps) {
  const [data, setData] = useState<UserActivityAnalyticsResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);

  useEffect(() => {
    let url = `/api/analytics/activity?range=${range}`;
    if (range === "custom" && startDate && endDate) {
      url += `&startDate=${startDate}&endDate=${endDate}`;
    }
    setLoading(true);
    fetch(url)
      .then((r) => r.json())
      .then((json) => {
        if (json.success && json.data) setData(json.data);
      })
      .catch((err) => console.error("Error loading activity analytics:", err))
      .finally(() => setLoading(false));
  }, [range, startDate, endDate]);

  if (loading && !data) {
    return (
      <div className="py-24 text-center text-slate-500 font-mono text-xs">
        Loading user action logs and triage velocity...
      </div>
    );
  }

  if (!data) return null;

  return (
    <div className="space-y-6">
      {/* Velocity Metric Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="p-4 rounded-xl bg-[#141720] border border-white/[0.07] shadow-md">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Total Logged Actions</span>
            <Activity className="w-4 h-4 text-blue-400" />
          </div>
          <div className="text-2xl font-bold font-mono text-slate-100 mt-2">
            {data.totalActions.toLocaleString()}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            Across {data.reviewVelocity.activeDays} active calendar days
          </div>
        </div>

        <div className="p-4 rounded-xl bg-[#141720] border border-white/[0.07] shadow-md">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Daily Triage Velocity</span>
            <Zap className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="text-2xl font-bold font-mono text-emerald-400 mt-2">
            {data.reviewVelocity.avgReviewsPerDay}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            Average actions per active day
          </div>
        </div>

        <div className="p-4 rounded-xl bg-[#141720] border border-white/[0.07] shadow-md">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Peak Activity Day</span>
            <Calendar className="w-4 h-4 text-purple-400" />
          </div>
          <div className="text-xl font-bold font-mono text-purple-400 mt-2 truncate">
            {data.reviewVelocity.peakDay}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            {data.reviewVelocity.peakCount} actions logged in 24 hours
          </div>
        </div>

        <div className="p-4 rounded-xl bg-[#141720] border border-white/[0.07] shadow-md">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Action Diversity</span>
            <CheckCircle2 className="w-4 h-4 text-indigo-400" />
          </div>
          <div className="text-2xl font-bold font-mono text-indigo-400 mt-2">
            {data.actionTypeBreakdown.length}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            Distinct operational user events
          </div>
        </div>
      </div>

      {/* Daily Activity Stacked Bar Chart */}
      <div className="p-5 sm:p-6 rounded-xl bg-[#141720] border border-white/[0.07] shadow-xl">
        <h2 className="text-base font-semibold text-slate-100 mb-1">
          Daily Action Pacing & Velocity
        </h2>
        <p className="text-xs text-slate-400 mb-5">
          Breakdown of user decisions (rejections, approvals, outreach) over time
        </p>

        <div className="h-64 w-full">
          {data.dailyActions.length > 0 ? (
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={data.dailyActions}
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
                <Legend wrapperStyle={{ fontSize: "11px", paddingTop: "8px" }} />
                <Bar
                  dataKey="approvals"
                  stackId="a"
                  fill="#10b981"
                  name="Approvals & Qualifications"
                  radius={[0, 0, 0, 0]}
                />
                <Bar
                  dataKey="outreach"
                  stackId="a"
                  fill="#3b82f6"
                  name="Outreach Dispatches"
                  radius={[0, 0, 0, 0]}
                />
                <Bar
                  dataKey="rejections"
                  stackId="a"
                  fill="#f43f5e"
                  name="Rejections & Deletions"
                  radius={[0, 0, 0, 0]}
                />
                <Bar
                  dataKey="system"
                  stackId="a"
                  fill="#64748b"
                  name="System & Notes"
                  radius={[4, 4, 0, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          ) : (
            <div className="h-full flex items-center justify-center text-xs text-slate-500 font-mono">
              No activity recorded in this date range.
            </div>
          )}
        </div>
      </div>

      {/* Action Type Breakdown Table */}
      <div className="p-5 sm:p-6 rounded-xl bg-[#141720] border border-white/[0.07] shadow-xl">
        <h2 className="text-base font-semibold text-slate-100 mb-4">
          Detailed Action Category Breakdown
        </h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {data.actionTypeBreakdown.map((act) => (
            <div
              key={act.type}
              className="p-3.5 rounded-lg bg-[#0d0f16] border border-white/[0.05] flex items-center justify-between"
            >
              <div>
                <div className="text-xs font-medium text-slate-200">
                  {act.label}
                </div>
                <div className="text-[10px] text-slate-500 font-mono">
                  {act.type}
                </div>
              </div>
              <div className="text-lg font-bold font-mono text-blue-400">
                {act.count}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
