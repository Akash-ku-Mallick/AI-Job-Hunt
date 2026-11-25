"use client";

import React, { useEffect, useState } from "react";
import { Server, ShieldAlert, FileCheck2, RefreshCw } from "lucide-react";

export default function AdminSystemPage() {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  const load = () => {
    setLoading(true);
    fetch("/api/admin/system")
      .then((r) => r.json())
      .then((j) => {
        if (j.success) setData(j.data);
      })
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
  }, []);

  if (loading && !data) {
    return <p className="text-xs font-mono text-slate-500 py-16 text-center">Loading system telemetry...</p>;
  }
  if (!data) return null;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-lg font-semibold text-slate-100">System Health & Audit Logs</h1>
          <p className="text-xs text-slate-400">Worker heartbeats, global suppressions, and immutable admin audit trail</p>
        </div>
        <button
          type="button"
          onClick={load}
          className="p-2 rounded-lg bg-[#12151e] border border-white/[0.08] text-slate-300 cursor-pointer"
        >
          <RefreshCw size={13} className={loading ? "animate-spin" : ""} />
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="bg-[#12151e] border border-white/[0.08] rounded-xl p-5 space-y-3">
          <h2 className="text-sm font-semibold text-slate-100 flex items-center gap-2">
            <Server size={15} className="text-emerald-400" /> Automation Worker
          </h2>
          {data.worker ? (
            <div className="text-xs font-mono space-y-1 text-slate-300">
              <p>Status: <span className={data.worker.online ? "text-emerald-400" : "text-rose-400"}>{data.worker.online ? "ONLINE" : "OFFLINE"}</span></p>
              <p>PID: {data.worker.pid} · Version: {data.worker.version}</p>
              <p>Active Enabled Users: {data.worker.activeUsersCount}</p>
              <p>Last Heartbeat: {data.worker.updatedAt ? new Date(data.worker.updatedAt).toLocaleString() : "—"}</p>
            </div>
          ) : (
            <p className="text-xs text-slate-500 font-mono">No worker heartbeat recorded yet.</p>
          )}
        </div>

        <div className="bg-[#12151e] border border-white/[0.08] rounded-xl p-5 space-y-3">
          <h2 className="text-sm font-semibold text-slate-100 flex items-center gap-2">
            <ShieldAlert size={15} className="text-amber-400" /> Global Email Suppressions
          </h2>
          <div className="space-y-1.5">
            {(data.suppressions || []).map((s: any, idx: number) => (
              <div key={idx} className="flex justify-between bg-black/30 rounded-lg px-3 py-1.5 text-xs font-mono">
                <span className="text-slate-200">{s.scope} ({s.category})</span>
                <span className="text-amber-300">{s.count}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="bg-[#12151e] border border-white/[0.08] rounded-xl p-5 space-y-3">
        <h2 className="text-sm font-semibold text-slate-100 flex items-center gap-2">
          <FileCheck2 size={15} className="text-blue-400" /> Admin Audit Logs
        </h2>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-white/[0.08] text-slate-400 font-mono text-[11px]">
                <th className="pb-2">Timestamp</th>
                <th className="pb-2">Actor</th>
                <th className="pb-2">Action</th>
                <th className="pb-2">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.04]">
              {(data.auditLogs || []).map((a: any) => (
                <tr key={a._id}>
                  <td className="py-2 font-mono text-[11px] text-slate-400">{new Date(a.timestamp).toLocaleString()}</td>
                  <td className="py-2 font-mono text-[11px] text-slate-200">{a.actorEmail}</td>
                  <td className="py-2 font-mono text-[11px] text-amber-300">{a.action}</td>
                  <td className="py-2 font-mono text-[10px] text-slate-400 truncate max-w-md">
                    {JSON.stringify(a.details || {})}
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
