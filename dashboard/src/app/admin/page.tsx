"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  Users,
  Activity,
  MailCheck,
  TrendingUp,
  Server,
  RefreshCw,
  ArrowUpRight,
} from "lucide-react";

export default function AdminOverviewPage() {
  const [days, setDays] = useState(30);
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [isSubdomain, setIsSubdomain] = useState(true);

  useEffect(() => {
    if (typeof window !== "undefined") {
      setIsSubdomain(window.location.hostname.toLowerCase().startsWith("admin."));
    }
  }, []);

  const load = (d: number) => {
    setLoading(true);
    fetch(`/api/admin/overview?days=${d}`)
      .then((r) => r.json())
      .then((j) => {
        if (j.success) setData(j.data);
      })
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load(days);
  }, [days]);

  const base = isSubdomain ? "" : "/admin";

  if (loading && !data) {
    return <p className="text-xs font-mono text-slate-500 py-16 text-center">Loading executive metrics...</p>;
  }
  if (!data) return null;

  const u = data.users;
  const h = data.platformHealth;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold text-slate-100">Executive Platform Overview</h1>
          <p className="text-xs text-slate-400">
            Multi-user growth, activation funnel, feature adoption, and outreach health
          </p>
        </div>
        <div className="flex items-center gap-2">
          {[7, 30, 90].map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => setDays(d)}
              className={`px-2.5 py-1.5 rounded-lg text-xs font-mono border cursor-pointer ${
                days === d
                  ? "bg-amber-600 text-white border-amber-500"
                  : "bg-[#12151e] text-slate-400 border-white/[0.08] hover:text-slate-200"
              }`}
            >
              {d}d
            </button>
          ))}
          <button
            type="button"
            onClick={() => load(days)}
            className="p-2 rounded-lg bg-[#12151e] border border-white/[0.08] text-slate-300 hover:text-white cursor-pointer"
            title="Refresh"
          >
            <RefreshCw size={13} className={loading ? "animate-spin" : ""} />
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        <div className="bg-[#12151e] border border-white/[0.08] rounded-xl p-4">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Total Users</span>
            <Users size={15} className="text-blue-400" />
          </div>
          <p className="text-2xl font-bold font-mono text-slate-100 mt-2">{u.totalUsers}</p>
          <p className="text-[11px] text-slate-500 mt-1">
            {u.activeUsers} active · +{u.newUsersWindow} in {days}d
          </p>
        </div>

        <div className="bg-[#12151e] border border-white/[0.08] rounded-xl p-4">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>DAU / WAU / MAU</span>
            <Activity size={15} className="text-emerald-400" />
          </div>
          <p className="text-2xl font-bold font-mono text-emerald-400 mt-2">
            {u.dau} / {u.wau} / {u.mau}
          </p>
          <p className="text-[11px] text-slate-500 mt-1">Stickiness (DAU/MAU): {u.stickiness}%</p>
        </div>

        <div className="bg-[#12151e] border border-white/[0.08] rounded-xl p-4">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Outreach Success</span>
            <TrendingUp size={15} className="text-amber-400" />
          </div>
          <p className="text-2xl font-bold font-mono text-amber-400 mt-2">{h.successRate}%</p>
          <p className="text-[11px] text-slate-500 mt-1">
            {h.succeeded} positive / {h.trackedThreads} threads
          </p>
        </div>

        <div className="bg-[#12151e] border border-white/[0.08] rounded-xl p-4">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Delivery Health</span>
            <MailCheck size={15} className="text-cyan-400" />
          </div>
          <p className="text-2xl font-bold font-mono text-cyan-400 mt-2">{h.deliveryRate}%</p>
          <p className="text-[11px] text-slate-500 mt-1">
            {h.bounced} bounced · {h.silentFailed} silent fail
          </p>
        </div>

        <div className="bg-[#12151e] border border-white/[0.08] rounded-xl p-4 col-span-2 lg:col-span-1">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Worker Status</span>
            <Server size={15} className={h.workerOnline ? "text-emerald-400" : "text-rose-400"} />
          </div>
          <p className={`text-xl font-bold font-mono mt-2 ${h.workerOnline ? "text-emerald-400" : "text-rose-400"}`}>
            {h.workerOnline ? "ONLINE" : "OFFLINE"}
          </p>
          <p className="text-[11px] text-slate-500 mt-1">{h.totalJobs.toLocaleString()} active jobs</p>
        </div>
      </div>

      {/* Funnel & Feature Adoption */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-[#12151e] border border-white/[0.08] rounded-xl p-5 space-y-4">
          <h2 className="text-sm font-semibold text-slate-100">User Activation Funnel</h2>
          <div className="space-y-2.5">
            {(data.activationFunnel || []).map((row: any) => {
              const pct = u.totalUsers > 0 ? Math.round((row.count / u.totalUsers) * 100) : 0;
              return (
                <div key={row.stage} className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="text-slate-300">{row.stage}</span>
                    <span className="font-mono text-slate-200">
                      {row.count} ({pct}%)
                    </span>
                  </div>
                  <div className="w-full h-2 rounded-full bg-white/[0.06] overflow-hidden">
                    <div className="h-full bg-amber-500 rounded-full" style={{ width: `${pct}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="bg-[#12151e] border border-white/[0.08] rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-100">Feature Adoption Matrix</h2>
            <Link
              href={`${base}/market-sentiment`}
              className="text-xs text-amber-400 hover:text-amber-300 inline-flex items-center gap-1"
            >
              <span>Market Sentiment</span>
              <ArrowUpRight size={12} />
            </Link>
          </div>
          <div className="space-y-2.5">
            {(data.featureAdoption || []).map((f: any) => (
              <div
                key={f.feature}
                className="flex items-center justify-between bg-black/30 border border-white/[0.05] rounded-lg px-3 py-2 text-xs"
              >
                <span className="text-slate-200">{f.feature}</span>
                <span className="font-mono text-emerald-400">
                  {f.users} users ({f.pct}%)
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Recent Signups */}
      <div className="bg-[#12151e] border border-white/[0.08] rounded-xl p-5 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-100">Recent Registrations</h2>
          <Link href={`${base}/users`} className="text-xs text-blue-400 hover:text-blue-300">
            Manage all users
          </Link>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-white/[0.08] text-slate-400 font-mono text-[11px]">
                <th className="pb-2">User</th>
                <th className="pb-2">Role</th>
                <th className="pb-2">Status</th>
                <th className="pb-2">Joined</th>
                <th className="pb-2 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.04]">
              {(data.recentSignups || []).map((usr: any) => (
                <tr key={usr._id}>
                  <td className="py-2.5">
                    <p className="font-medium text-slate-200">{usr.name}</p>
                    <p className="text-[11px] font-mono text-slate-400">{usr.email}</p>
                  </td>
                  <td className="py-2.5 font-mono text-[11px] text-amber-300">{usr.userType}</td>
                  <td className="py-2.5">
                    <span
                      className={`text-[10px] font-mono px-2 py-0.5 rounded border ${
                        usr.isActive
                          ? "bg-emerald-500/10 text-emerald-300 border-emerald-500/20"
                          : "bg-rose-500/10 text-rose-300 border-rose-500/20"
                      }`}
                    >
                      {usr.isActive ? "Active" : "Deactivated"}
                    </span>
                  </td>
                  <td className="py-2.5 font-mono text-[11px] text-slate-400">
                    {usr.createdAt ? new Date(usr.createdAt).toLocaleDateString() : "—"}
                  </td>
                  <td className="py-2.5 text-right">
                    <Link
                      href={`${base}/users/${usr._id}`}
                      className="text-blue-400 hover:text-blue-300 font-mono text-[11px]"
                    >
                      Inspect
                    </Link>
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
