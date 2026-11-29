"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { Search, RefreshCw, Shield, UserCheck, UserX, Loader2 } from "lucide-react";
import toast from "react-hot-toast";
import DarkSelect from "@/components/ui/DarkSelect";
import { useAppSelector } from "@/lib/store/hooks";
import {
  useGetAdminUsersQuery,
  useUpdateAdminUserMutation,
} from "@/lib/store/api/adminApi";

export default function AdminUsersPage() {
  const { user: currentUser } = useAppSelector((s) => s.auth);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [role, setRole] = useState("all");
  const [isSubdomain, setIsSubdomain] = useState(true);

  useEffect(() => {
    if (typeof window !== "undefined") {
      setIsSubdomain(window.location.hostname.toLowerCase().startsWith("admin."));
    }
  }, []);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(search), 200);
    return () => clearTimeout(t);
  }, [search]);

  const {
    data: res,
    isFetching: loading,
    refetch: loadUsers,
  } = useGetAdminUsersQuery({
    page,
    limit: 20,
    search: debouncedSearch,
    role,
  });

  const [updateAdminUser] = useUpdateAdminUserMutation();
  const [mutatingUserId, setMutatingUserId] = useState<string | null>(null);

  const users: any[] = res?.success ? res.data?.users || [] : [];
  const total: number = res?.success ? res.data?.total || 0 : 0;
  const totalPages: number = res?.success ? res.data?.totalPages || 1 : 1;

  const toggleActive = async (u: any) => {
    setMutatingUserId(u._id);
    try {
      const json = await updateAdminUser({
        id: u._id,
        patch: { isActive: !u.isActive },
      }).unwrap();
      if (json.success) {
        toast.success(`${u.email} ${u.isActive ? "deactivated" : "activated"}`);
        loadUsers();
      } else {
        toast.error(json.error || "Update failed");
      }
    } catch (err: unknown) {
      toast.error((err as { data?: { error?: string } })?.data?.error || "Failed to update user");
    } finally {
      setMutatingUserId((prev) => (prev === u._id ? null : prev));
    }
  };

  const changeRole = async (u: any, newRole: string) => {
    setMutatingUserId(u._id);
    try {
      const json = await updateAdminUser({
        id: u._id,
        patch: { userType: newRole },
      }).unwrap();
      if (json.success) {
        toast.success(`Updated role for ${u.email} to ${newRole}`);
        loadUsers();
      } else {
        toast.error(json.error || "Role update failed");
      }
    } catch (err: unknown) {
      toast.error((err as { data?: { error?: string } })?.data?.error || "Failed to update role");
    } finally {
      setMutatingUserId((prev) => (prev === u._id ? null : prev));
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
                    <DarkSelect
                      instanceId={`admin-role-${u._id}`}
                      compact
                      accentColor="amber"
                      isDisabled={mutatingUserId === u._id}
                      className={`min-w-[120px] ${mutatingUserId === u._id ? "opacity-60" : ""}`}
                      options={[
                        { value: "user", label: "user" },
                        { value: "admin", label: "admin" },
                        { value: "superadmin", label: "superadmin" },
                      ]}
                      value={u.userType}
                      onChange={(val) => {
                        if (val && String(val) !== u.userType) changeRole(u, String(val));
                      }}
                    />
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
                      disabled={mutatingUserId === u._id}
                      className={`px-2 py-1 rounded text-[11px] inline-flex items-center gap-1 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                        u.isActive
                          ? "bg-rose-500/15 text-rose-300 hover:bg-rose-500/25"
                          : "bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25"
                      }`}
                    >
                      {mutatingUserId === u._id ? (
                        <Loader2 size={11} className="animate-spin" />
                      ) : u.isActive ? (
                        <UserX size={11} />
                      ) : (
                        <UserCheck size={11} />
                      )}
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
