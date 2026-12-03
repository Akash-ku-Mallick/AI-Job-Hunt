"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  LayoutDashboard,
  Users,
  Activity,
  TrendingUp,
  Server,
  LogOut,
  ShieldCheck,
  Menu,
  X,
} from "lucide-react";
import { useAppDispatch, useAppSelector } from "@/lib/store/hooks";
import { logout } from "@/lib/store/slices/authSlice";
import { useLogoutMutation } from "@/lib/store/api/authApi";
import toast from "react-hot-toast";

export default function AdminShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const dispatch = useAppDispatch();
  const { user } = useAppSelector((state) => state.auth);
  const [logoutMutation] = useLogoutMutation();
  const [isSubdomain, setIsSubdomain] = useState(true);
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    if (typeof window !== "undefined") {
      setIsSubdomain(window.location.hostname.toLowerCase().startsWith("admin."));
    }
  }, []);

  if (pathname === "/login" || pathname === "/admin/login") {
    return <>{children}</>;
  }

  const base = isSubdomain ? "" : "/admin";
  const navItems = [
    { href: base || "/", match: ["/admin", "/"], label: "Executive Overview", icon: LayoutDashboard, exact: true },
    { href: `${base}/users`, match: ["/admin/users", "/users"], label: "User Statistics", icon: Users },
    { href: `${base}/behavior`, match: ["/admin/behavior", "/behavior"], label: "Behavior & Friction", icon: Activity },
    { href: `${base}/market-sentiment`, match: ["/admin/market-sentiment", "/market-sentiment"], label: "Market Sentiment", icon: TrendingUp },
    { href: `${base}/system`, match: ["/admin/system", "/system"], label: "System & Audit Logs", icon: Server },
  ];

  const handleLogout = async () => {
    try {
      await logoutMutation().unwrap();
    } catch {}
    dispatch(logout());
    toast.success("Signed out of Admin Console");
    router.replace(isSubdomain ? "/login" : "/admin/login");
  };

  const NavContent = () => (
    <div className="flex flex-col h-full justify-between p-4">
      <div className="space-y-6">
        <div className="flex items-center gap-2.5 px-2 pt-1">
          <div className="w-8 h-8 rounded-lg bg-amber-500/15 border border-amber-500/30 text-amber-400 flex items-center justify-center shrink-0">
            <ShieldCheck size={16} />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-semibold text-slate-100 truncate">Job Hunt Admin</p>
            <p className="text-[10px] font-mono text-amber-400/90 uppercase tracking-wider">
              {user?.userType || "admin"} console
            </p>
          </div>
        </div>

        <nav className="space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = item.exact
              ? item.match.includes(pathname)
              : item.match.some((m) => pathname === m || pathname.startsWith(`${m}/`));
            return (
              <Link
                key={item.label}
                href={item.href}
                onClick={() => setMobileOpen(false)}
                className={`flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium transition-colors ${
                  active
                    ? "bg-amber-500/15 text-amber-300 border border-amber-500/30"
                    : "text-slate-400 hover:text-slate-100 hover:bg-white/[0.04]"
                }`}
              >
                <Icon size={15} />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>
      </div>

      <div className="border-t border-white/[0.08] pt-4 space-y-3">
        <div className="px-2">
          <p className="text-xs font-medium text-slate-200 truncate">{user?.name || "Admin"}</p>
          <p className="text-[10px] font-mono text-slate-500 truncate">{user?.email}</p>
        </div>
        <button
          type="button"
          onClick={handleLogout}
          className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-medium text-rose-300 hover:bg-rose-500/10 border border-transparent hover:border-rose-500/20 transition-colors cursor-pointer"
        >
          <LogOut size={14} />
          <span>Sign Out</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#090b10] text-slate-100 flex flex-col md:flex-row">
      {/* Mobile Header */}
      <div className="md:hidden flex items-center justify-between px-4 py-3 border-b border-white/[0.08] bg-[#0e1118]">
        <div className="flex items-center gap-2">
          <ShieldCheck size={16} className="text-amber-400" />
          <span className="text-xs font-semibold">Admin Console</span>
        </div>
        <button
          type="button"
          onClick={() => setMobileOpen((v) => !v)}
          className="p-1.5 rounded-lg bg-white/[0.04] text-slate-300"
        >
          {mobileOpen ? <X size={16} /> : <Menu size={16} />}
        </button>
      </div>

      {mobileOpen && (
        <div className="md:hidden border-b border-white/[0.08] bg-[#0e1118]">
          <NavContent />
        </div>
      )}

      {/* Desktop Sidebar */}
      <aside className="hidden md:flex md:w-60 md:shrink-0 border-r border-white/[0.08] bg-[#0e1118] flex-col sticky top-0 h-screen">
        <NavContent />
      </aside>

      <main className="flex-1 min-w-0 p-4 sm:p-6 lg:p-8 overflow-x-hidden">
        <div className="max-w-7xl mx-auto">{children}</div>
      </main>
    </div>
  );
}
