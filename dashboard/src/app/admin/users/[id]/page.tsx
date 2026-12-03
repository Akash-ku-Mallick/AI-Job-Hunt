"use client";

import React, { use, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, KeyRound, Loader2 } from "lucide-react";
import toast from "react-hot-toast";
import {
  useGetAdminUserByIdQuery,
  useUpdateAdminUserMutation,
} from "@/lib/store/api/adminApi";

export default function AdminUserDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const [isSubdomain, setIsSubdomain] = useState(true);

  const { data: res, isFetching: loading, refetch: load } = useGetAdminUserByIdQuery(id);
  const [updateAdminUser, { isLoading: revoking }] = useUpdateAdminUserMutation();
  const data = res?.success ? res.data : null;

  useEffect(() => {
    if (typeof window !== "undefined") {
      setIsSubdomain(window.location.hostname.toLowerCase().startsWith("admin."));
    }
  }, []);

  const revokeSessions = async () => {
    try {
      await updateAdminUser({
        id,
        patch: { revokeSessions: true },
      }).unwrap();
      toast.success("All active sessions revoked");
      load();
    } catch {
      toast.error("Failed to revoke sessions");
    }
  };

  const base = isSubdomain ? "" : "/admin";

  if (loading && !data) {
    return <p className="text-xs font-mono text-slate-500 py-16 text-center">Loading user telemetry...</p>;
  }
  if (!data) return <p className="text-xs text-slate-400">User not found.</p>;

  const u = data.user;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <Link href={`${base}/users`} className="inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-white">
          <ArrowLeft size={14} /> Back to users
        </Link>
        <button
          type="button"
          onClick={revokeSessions}
          disabled={revoking}
          className="px-3 py-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-rose-300 text-xs font-medium flex items-center gap-1.5 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
        >
          {revoking ? <Loader2 size={12} className="animate-spin" /> : <KeyRound size={12} />}
          {revoking ? "Revoking..." : "Revoke All Sessions"}
        </button>
      </div>

      <div className="bg-[#12151e] border border-white/[0.08] rounded-xl p-5 grid grid-cols-1 md:grid-cols-3 gap-4">
        <div>
          <p className="text-base font-semibold text-slate-100">{u.name}</p>
          <p className="text-xs font-mono text-slate-400">{u.email}</p>
          <p className="text-[11px] font-mono text-amber-300 mt-1">
            Role: {u.userType} · {u.isActive ? "Active" : "Deactivated"}
          </p>
        </div>
        <div className="text-xs space-y-1 font-mono text-slate-300">
          <p>Logins: {u.loginCount}</p>
          <p>Last Login: {u.lastLoginAt ? new Date(u.lastLoginAt).toLocaleString() : "—"}</p>
          <p>Last Active: {u.lastActiveAt ? new Date(u.lastActiveAt).toLocaleString() : "—"}</p>
        </div>
        <div className="text-xs space-y-1 font-mono text-slate-300">
          <p>Resume Uploaded: {u.hasResume ? "Yes" : "No"}</p>
          <p>Email Configured: {u.hasEmailConfig ? "Yes" : "No"}</p>
          <p>Autonomous Worker: {u.automationEnabled ? "Enabled" : "Off"}</p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-[#12151e] border border-white/[0.08] rounded-xl p-5 space-y-3">
          <h2 className="text-sm font-semibold text-slate-100">Tracked Email Threads</h2>
          <div className="space-y-2">
            {(data.threadsByStatus || []).map((t: any) => (
              <div key={t.status} className="flex justify-between bg-black/30 rounded-lg px-3 py-2 text-xs font-mono">
                <span className="text-slate-200">{t.status}</span>
                <span className="text-slate-300">
                  {t.count} {t.avgScore !== null ? `· Avg AI Score ${t.avgScore}/100` : ""}
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className="bg-[#12151e] border border-white/[0.08] rounded-xl p-5 space-y-3">
          <h2 className="text-sm font-semibold text-slate-100">Active Sessions ({data.activeSessions?.length || 0})</h2>
          <div className="space-y-2 max-h-56 overflow-y-auto">
            {(data.activeSessions || []).map((s: any) => (
              <div key={s._id} className="bg-black/30 rounded-lg px-3 py-2 text-[11px] font-mono text-slate-400">
                <p className="text-slate-200 truncate">{s.userAgent}</p>
                <p>IP: {s.ipAddress} · Created: {new Date(s.createdAt).toLocaleString()}</p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
