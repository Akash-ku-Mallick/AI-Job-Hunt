"use client";

import React, { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import { Search, RefreshCw, Shield, UserCheck, UserX } from "lucide-react";
import toast from "react-hot-toast";
import { useAppSelector } from "@/lib/store/hooks";

export default function AdminUsersPage() {
  const { user: currentUser } = useAppSelector((s) => s.auth);
  const [users, setUsers] = useState<any[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [search, setSearch] = useState("");
  const [role, setRole] = useState("all");
  const [loading, setLoading] = useState(true);
  const [isSubdomain, setIsSubdomain] = useState(true);

  useEffect(() => {
    if (typeof window !== "undefined") {
      setIsSubdomain(window.location.hostname.toLowerCase().startsWith("admin."));
    }
  }, []);

  const loadUsers = useCallback(() => {
    setLoading(true);
    const qs = new URLSearchParams({
      page: String(page),
      limit: "20",
      search,
      role,
    });
    fetch(`/api/admin/users?${qs.toString()}`)
      .then((r) => r.json())
      .then((j) => {
        if (j.success && j.data) {
          setUsers(j.data.users || []);
          setTotal(j.data.total || 0);
          setTotalPages(j.data.totalPages || 1);
        }
      })
      .finally(() => setLoading(false));
  }, [page, search, role]);

  useEffect(() => {
    const t = setTimeout(loadUsers, 200);
    return () => clearTimeout(t);
  }, [loadUsers]);

  const toggleActive = async (u: any) => {
    try {
      const res = await fetch(`/api/admin/users/${u._id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isActive: !u.isActive }),
      });
      const json = await res.json();
      if (res.ok && json.success) {
        toast.success(`${u.email} ${u.isActive ? "deactivated" : "activated"}`);
        loadUsers();
      } else {
        toast.error(json.error || "Update failed");
      }
    } catch {
      toast.error("Failed to update user");
    }
  };

  const changeRole = async (u: any, newRole: string) => {
    try {
      const res = await fetch(`/api/admin/users/${u._id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userType: newRole }),
      });
      const json = await res.json();
      if (res.ok && json.success) {
        toast.success(`Updated role for ${u.email} to ${newRole}`);
        loadUsers();
      } else {
        toast.error(json.error || "Role update failed");
      }
    } catch {
      toast.error("Failed to update role");
    }
  };

  const base = isSubdomain ? "" : "/admin";

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold text-slate-100">User Statistics & Governance</h1>
          <p className="text-xs text-slate-400">{total} total accounts registered</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search size={14} className="absolute left-3 top-2.5 text-slate-500" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search name or email..."
              className="bg-[#12151e] border border-white/[0.08] rounded-lg pl-8 pr-3 py-1.5 text-xs text-slate-100 focus:outline-none focus:border-amber-500"
            />
          </div>
          <select
            value={role}
            onChange={(e) => {
              setRole(e.target.value);
              setPage(1);
            }}
            className="bg-[#12151e] border border-white/[0.08] rounded-lg px-2.5 py-1.5 text-xs text-slate-200 focus:outline-none"
          >
            <option value="all">All Roles</option>
            <option value="user">User</option>
            <option value="admin">Admin</option>
            <option value="superadmin">Superadmin</option>
          </select>
          <button
            type="button"
            onClick={loadUsers}
            className="p-2 rounded-lg bg-[#12151e] border border-white/[0.08] text-slate-300 hover:text-white cursor-pointer"
          >
            <RefreshCw size={13} className={loading ? "animate-spin" : ""} />
          </button>
        </div>
      </div>

      <div className="bg-[#12151e] border border-white/[0.08] rounded-xl p-4 overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-white/[0.08] text-slate-400 font-mono text-[11px]">
              <th className="pb-3">User</th>
              <th className="pb-3">Role</th>
              <th className="pb-3">Setup</th>
              <th className="pb-3 text-right">Jobs</th>
              <th className="pb-3 text-right">Outreach (OK/Fail)</th>
              <th className="pb-3 text-right">Sessions</th>
              <th className="pb-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/[0.04]">
            {users.map((u) => (
              <tr key={u._id} className="hover:bg-white/[0.02]">
                <td className="py-3 pr-3">
                  <Link href={`${base}/users/${u._id}`} className="font-medium text-slate-100 hover:text-amber-300">
                    {u.name}
                  </Link>
                  <p className="text-[11px] font-mono text-slate-400">{u.email}</p>
                </td>
                <td className="py-3 px-2">
                  {currentUser?.userType === "superadmin" && currentUser._id !== u._id ? (
                    <select
                      value={u.userType}
                      onChange={(e) => changeRole(u, e.target.value)}
                      className="bg-black/40 border border-white/[0.08] rounded px-2 py-1 text-[11px] font-mono text-amber-300"
                    >
                      <option value="user">user</option>
                      <option value="admin">admin</option>
                      <option value="superadmin">superadmin</option>
                    </select>
                  ) : (
                    <span className="font-mono text-[11px] text-amber-300 inline-flex items-center gap-1">
                      <Shield size={11} />
                      {u.userType}
                    </span>
                  )}
                </td>
                <td className="py-3 px-2 font-mono text-[10px]">
                  <span className={u.hasResume ? "text-emerald-400" : "text-slate-500"}>CV</span> ·{" "}
                  <span className={u.hasEmailConfig ? "text-emerald-400" : "text-slate-500"}>SMTP</span> ·{" "}
                  <span className={u.analyticsConsent ? "text-blue-400" : "text-slate-500"}>Consent</span>
                </td>
                <td className="py-3 px-2 text-right font-mono text-slate-200">{u.stats.jobsTotal}</td>
                <td className="py-3 px-2 text-right font-mono">
                  <span className="text-slate-200">{u.stats.threadsTotal}</span>{" "}
                  <span className="text-[10px] text-emerald-400">({u.stats.threadsSucceeded}</span>/
                  <span className="text-[10px] text-rose-400">{u.stats.threadsFailed})</span>
                </td>
                <td className="py-3 px-2 text-right font-mono text-slate-300">{u.stats.activeSessions}</td>
                <td className="py-3 pl-2 text-right space-x-2">
                  <Link
                    href={`${base}/users/${u._id}`}
                    className="px-2 py-1 rounded bg-white/[0.05] hover:bg-white/[0.1] text-[11px] text-blue-300"
                  >
                    Details
                  </Link>
                  {currentUser?._id !== u._id && (
                    <button
                      type="button"
                      onClick={() => toggleActive(u)}
                      className={`px-2 py-1 rounded text-[11px] inline-flex items-center gap-1 cursor-pointer ${
                        u.isActive
                          ? "bg-rose-500/15 text-rose-300 hover:bg-rose-500/25"
                          : "bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25"
                      }`}
                    >
                      {u.isActive ? <UserX size={11} /> : <UserCheck size={11} />}
                      <span>{u.isActive ? "Deactivate" : "Activate"}</span>
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>

        {totalPages > 1 && (
          <div className="flex items-center justify-between pt-4 border-t border-white/[0.06] text-xs">
            <span className="text-slate-400 font-mono">
              Page {page} / {totalPages}
            </span>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => p - 1)}
                className="px-3 py-1 rounded bg-white/[0.05] disabled:opacity-40 cursor-pointer"
              >
                Prev
              </button>
              <button
                type="button"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => p + 1)}
                className="px-3 py-1 rounded bg-white/[0.05] disabled:opacity-40 cursor-pointer"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
