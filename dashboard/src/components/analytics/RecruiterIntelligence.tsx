"use client";

import React, { useState, useEffect } from "react";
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
  Send,
  MessageSquare,
  Award,
  Sparkles,
  ShieldCheck,
  Building,
} from "lucide-react";
import { RecruiterAnalyticsResponse } from "@/lib/analytics/aggregations";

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

  useEffect(() => {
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

  if (loading && !data) {
    return (
      <div className="py-24 text-center text-slate-500 font-mono text-xs">
        Loading HR contacts enrichment and outbound delivery metrics...
      </div>
    );
  }

  if (!data) return null;

  return (
    <div className="space-y-6">
      {/* 4-Card Delivery Metric Ribbon */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="p-4 rounded-xl bg-[#141720] border border-white/[0.07] shadow-md">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Enriched HR Contacts</span>
            <Users className="w-4 h-4 text-cyan-400" />
          </div>
          <div className="text-2xl font-bold font-mono text-slate-100 mt-2">
            {data.enrichment.totalContacts.toLocaleString()}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            {data.enrichment.withEmail} with confirmed email ({data.enrichment.emailYieldPercentage}%)
          </div>
        </div>

        <div className="p-4 rounded-xl bg-[#141720] border border-white/[0.07] shadow-md">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Email Delivery Health</span>
            <MailCheck className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="text-2xl font-bold font-mono text-emerald-400 mt-2">
            {data.outreachDelivery.deliveryRate}%
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            {data.outreachDelivery.deliveredCount} delivered • {data.outreachDelivery.bouncedCount} bounced
          </div>
        </div>

        <div className="p-4 rounded-xl bg-[#141720] border border-white/[0.07] shadow-md">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Inbound Human Replies</span>
            <MessageSquare className="w-4 h-4 text-indigo-400" />
          </div>
          <div className="text-2xl font-bold font-mono text-indigo-400 mt-2">
            {data.outreachDelivery.repliesCount}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            {data.outreachDelivery.responseRate}% response rate on delivered
          </div>
        </div>

        <div className="p-4 rounded-xl bg-[#141720] border border-white/[0.07] shadow-md">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Interview Invites & Offers</span>
            <Award className="w-4 h-4 text-pink-400" />
          </div>
          <div className="text-2xl font-bold font-mono text-pink-400 mt-2">
            {data.outreachDelivery.offersCount + data.outreachDelivery.interviewCount}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            {data.outreachDelivery.offersCount} confirmed offers • {data.outreachDelivery.interviewCount} interviews
          </div>
        </div>
      </div>

      {/* Grid: Intent Breakdown Pie Chart & Top Engaged Employers */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left Column: Email Intent Distribution (5 cols) */}
        <div className="lg:col-span-5 p-5 sm:p-6 rounded-xl bg-[#141720] border border-white/[0.07] shadow-xl">
          <h2 className="text-base font-semibold text-slate-100 flex items-center gap-2 mb-1">
            <Sparkles className="w-4 h-4 text-blue-400" />
            Inbound Intent Classification
          </h2>
          <p className="text-xs text-slate-400 mb-4">
            AI classification of received recruiter messages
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
                No inbound emails recorded in this range.
              </div>
            )}
          </div>
        </div>

        {/* Right Column: Top Engaging Employers (7 cols) */}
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
                    <td className="py-3 pr-3 font-semibold text-slate-200">
                      {c.company}
                    </td>
                    <td className="py-3 px-3 text-right font-mono text-emerald-400 font-bold">
                      {c.replies}
                    </td>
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
    </div>
  );
}
