"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Briefcase,
  Settings2,
  User,
  SearchCode,
  Users,
  UserPlus,
  Calendar,
  Layers,
  Database,
  Globe,
  Menu,
  X,
  ChevronLeft,
  ChevronRight,
  LogOut,
  Bot,
  Send,
  BarChart3
} from "lucide-react";
import { useState, useEffect } from "react";
import { useAppSelector } from "@/lib/store/hooks";
import { useLogoutMutation } from "@/lib/store/api/authApi";
import toast from "react-hot-toast";
import { useGetHrContactsQuery } from "@/lib/store/api/hrContactsApi";

export default function Navigation() {
  const pathname = usePathname();
  const router = useRouter();
  const { data: hrData } = useGetHrContactsQuery({ limit: 1 });
  const [dbConnected, setDbConnected] = useState<boolean>(true);
  const [isCollapsed, setIsCollapsed] = useState<boolean>(false);
  const [isMobileOpen, setIsMobileOpen] = useState<boolean>(false);
  const [mounted, setMounted] = useState<boolean>(false);

  const { user } = useAppSelector((state) => state.auth);
  const [logoutApi] = useLogoutMutation();

  useEffect(() => {
    setMounted(true);
    const savedCollapse = localStorage.getItem("sidebar-collapsed");
    if (savedCollapse !== null) {
      setIsCollapsed(savedCollapse === "true");
    }
  }, []);

  useEffect(() => {
    if (hrData) {
      setDbConnected(!!hrData.dbConnected);
    }
  }, [hrData]);

  const toggleCollapse = () => {
    const nextState = !isCollapsed;
    setIsCollapsed(nextState);
    localStorage.setItem("sidebar-collapsed", String(nextState));
  };

  const closeMobileSidebar = () => {
    setIsMobileOpen(false);
  };

  const handleLogout = () => {
    logoutApi();
    toast.success("Logged out successfully");
    router.push("/login");
  };

  const navItems = [
    { href: "/", label: "Jobs", icon: Briefcase },
    { href: "/scraper", label: "Scraper", icon: SearchCode },
    { href: "/jd-automation", label: "JD Automation", icon: Layers },
    { href: "/automation", label: "Automation", icon: Bot },
    { href: "/analytics", label: "Analytics", icon: BarChart3, matchPrefix: true },
    { href: "/hr-pipeline", label: "HR Pipeline", icon: Users },
    { href: "/hr-pipeline/outreach", label: "Cold Outreach", icon: Send, matchPrefix: true },
    { href: "/referral-program", label: "Referral Program", icon: UserPlus },
    { href: "/activity", label: "Activity", icon: Calendar },
    { href: "/profile", label: "Profile", icon: User },
    { href: "/integrations", label: "Portals", icon: Globe },
    { href: "/configs", label: "Configs", icon: Settings2 },
  ];

  const sidebarWidthClass = mounted && isCollapsed ? "w-16" : "w-60";

  return (
    <>
      {/* Mobile top header */}
      <header className="md:hidden sticky top-0 z-40 w-full flex items-center justify-between bg-[#0b0d13] border-b border-white/[0.08] px-4 py-3">
        <Link href="/" className="flex items-center gap-2.5">
          <div className="w-7 h-7 rounded-md bg-white/[0.06] border border-white/[0.1] text-slate-200 flex items-center justify-center">
            <Layers className="w-4 h-4 text-blue-400" />
          </div>
          <span className="font-semibold text-slate-100 text-sm tracking-tight">
            Job Hunt Agent
          </span>
        </Link>

        <div className="flex items-center gap-2.5">
          <span className={`w-2 h-2 rounded-full ${dbConnected ? "bg-emerald-400" : "bg-amber-400"}`} />
          <button
            onClick={() => setIsMobileOpen(!isMobileOpen)}
            className="p-1.5 rounded-md bg-white/[0.04] border border-white/[0.08] text-slate-300 hover:text-white transition-colors"
            aria-label="Toggle navigation menu"
          >
            {isMobileOpen ? <X size={16} /> : <Menu size={16} />}
          </button>
        </div>
      </header>

      {/* Mobile drawer backdrop */}
      {isMobileOpen && (
        <div
          onClick={closeMobileSidebar}
          className="md:hidden fixed inset-0 z-40 bg-black/60 backdrop-blur-sm transition-opacity"
        />
      )}

      {/* Mobile drawer menu */}
      <aside
        className={`md:hidden fixed top-0 bottom-0 left-0 z-50 w-64 bg-[#0b0d13] border-r border-white/[0.08] flex flex-col p-4 shadow-xl transition-transform duration-200 ${
          isMobileOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div className="flex items-center justify-between pb-4 mb-3 border-b border-white/[0.06]">
          <div className="flex items-center gap-2.5">
            <div className="w-7 h-7 rounded-md bg-white/[0.06] border border-white/[0.1] text-slate-200 flex items-center justify-center">
              <Layers className="w-4 h-4 text-blue-400" />
            </div>
            <span className="font-semibold text-slate-100 text-sm">Job Hunt Agent</span>
          </div>
          <button onClick={closeMobileSidebar} className="text-slate-400 hover:text-white p-1" aria-label="Close menu">
            <X size={16} />
          </button>
        </div>

        {/* User preview */}
        {user && (
          <div className="mb-3 p-2.5 rounded-lg bg-white/[0.03] border border-white/[0.06] flex items-center justify-between">
            <div className="flex items-center gap-2 min-w-0">
              <div className="w-7 h-7 rounded-md bg-white/[0.08] border border-white/[0.1] flex items-center justify-center text-xs font-medium text-slate-200 shrink-0">
                {user.name ? user.name.charAt(0).toUpperCase() : "U"}
              </div>
              <div className="truncate">
                <p className="text-xs font-medium text-slate-200 truncate">{user.name || "User"}</p>
                <p className="text-[11px] text-slate-400 truncate">{user.email}</p>
              </div>
            </div>
            <button
              onClick={handleLogout}
              className="p-1.5 text-slate-400 hover:text-red-400 transition-colors"
              title="Logout"
            >
              <LogOut size={15} />
            </button>
          </div>
        )}

        {/* Navigation list */}
        <nav className="flex-1 flex flex-col gap-1 overflow-y-auto">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = pathname === item.href || ("matchPrefix" in item && item.matchPrefix && pathname.startsWith(item.href + "/"));
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={closeMobileSidebar}
                className={`flex items-center gap-3 px-3 py-2 rounded-lg text-xs font-medium transition-colors ${
                  isActive
                    ? "bg-white/[0.08] text-white border border-white/[0.1]"
                    : "text-slate-400 hover:text-slate-200 hover:bg-white/[0.03]"
                }`}
              >
                <Icon size={16} className={isActive ? "text-blue-400" : "text-slate-400"} />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>

        {/* Footer info */}
        <div className="pt-3 border-t border-white/[0.06] mt-auto flex items-center justify-between text-xs text-slate-400 font-mono">
          <span className="flex items-center gap-1.5">
            <span className={`w-1.5 h-1.5 rounded-full ${dbConnected ? "bg-emerald-400" : "bg-amber-400"}`} />
            {dbConnected ? "Connected" : "Local"}
          </span>
          <span className="text-[11px] text-slate-500">v2.1</span>
        </div>
      </aside>

      {/* Desktop sidebar */}
      <aside
        className={`hidden md:flex flex-col shrink-0 min-h-screen bg-[#0b0d13] border-r border-white/[0.07] px-3 py-4 relative group z-30 transition-[width] duration-200 ${sidebarWidthClass}`}
      >
        {/* Collapse toggle */}
        <button
          onClick={toggleCollapse}
          className="absolute -right-3 top-5 w-6 h-6 rounded-full bg-[#181b24] border border-white/[0.12] text-slate-400 hover:text-white flex items-center justify-center transition-colors shadow-sm cursor-pointer z-50"
          title={isCollapsed ? "Expand sidebar" : "Collapse sidebar"}
        >
          {mounted && isCollapsed ? <ChevronRight size={13} /> : <ChevronLeft size={13} />}
        </button>

        {/* Brand header */}
        <div className="flex items-center gap-2.5 px-1 py-1 mb-4">
          <Link href="/" className="flex items-center gap-2.5 overflow-hidden">
            <div className="w-8 h-8 rounded-lg bg-white/[0.06] border border-white/[0.1] text-slate-200 flex items-center justify-center shrink-0">
              <Layers className="w-4 h-4 text-blue-400" />
            </div>

            <div className={`transition-opacity duration-200 ${mounted && isCollapsed ? "opacity-0 max-w-0 pointer-events-none" : "opacity-100 max-w-xs"}`}>
              <span className="font-semibold text-slate-100 text-sm whitespace-nowrap block">
                Job Hunt Agent
              </span>
              <span className="text-[10px] text-slate-400 font-mono block">
                Autonomous Dispatch
              </span>
            </div>
          </Link>
        </div>

        {/* Navigation items */}
        <nav className="flex-1 flex flex-col gap-0.5 mt-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = pathname === item.href || ("matchPrefix" in item && item.matchPrefix && pathname.startsWith(item.href + "/"));
            const collapsedState = mounted && isCollapsed;

            return (
              <Link
                key={item.href}
                href={item.href}
                className={`relative flex items-center rounded-lg text-xs font-medium transition-colors ${
                  collapsedState ? "justify-center px-0 py-2" : "px-2.5 py-2 gap-2.5"
                } ${
                  isActive
                    ? "bg-white/[0.08] text-white border border-white/[0.1]"
                    : "text-slate-400 hover:text-slate-200 hover:bg-white/[0.03] border border-transparent"
                }`}
              >
                <div className="shrink-0 flex items-center justify-center w-4 h-4">
                  <Icon size={16} className={isActive ? "text-blue-400" : "text-slate-400"} />
                </div>

                <span className={`whitespace-nowrap transition-opacity duration-200 ${
                  collapsedState ? "opacity-0 max-w-0 pointer-events-none" : "opacity-100 max-w-xs"
                }`}>
                  {item.label}
                </span>

                {/* Tooltip on hover when collapsed */}
                {collapsedState && (
                  <div className="absolute left-full ml-2 px-2.5 py-1 bg-[#181b24] border border-white/[0.1] rounded-md text-[11px] font-medium text-slate-200 shadow-lg opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none whitespace-nowrap z-50">
                    {item.label}
                  </div>
                )}
              </Link>
            );
          })}
        </nav>

        {/* User Card */}
        {user && (
          <div className="border-t border-white/[0.06] pt-3 pb-1 mt-auto">
            {mounted && isCollapsed ? (
              <div className="flex justify-center">
                <button
                  onClick={handleLogout}
                  className="w-8 h-8 rounded-lg bg-white/[0.04] border border-white/[0.08] text-slate-400 hover:text-red-400 flex items-center justify-center transition-colors"
                  title="Logout"
                >
                  <LogOut size={15} />
                </button>
              </div>
            ) : (
              <div className="flex items-center justify-between p-2 rounded-lg bg-white/[0.02] border border-white/[0.06]">
                <div className="flex items-center gap-2 min-w-0">
                  <div className="w-7 h-7 rounded-md bg-white/[0.08] border border-white/[0.1] flex items-center justify-center font-medium text-slate-200 text-xs shrink-0">
                    {user.name ? user.name.charAt(0).toUpperCase() : "U"}
                  </div>
                  <div className="truncate min-w-0">
                    <p className="text-xs font-medium text-slate-200 truncate">{user.name || "User"}</p>
                    <p className="text-[11px] text-slate-400 truncate">{user.email}</p>
                  </div>
                </div>
                <button
                  onClick={handleLogout}
                  className="p-1 rounded text-slate-400 hover:text-red-400 transition-colors"
                  title="Logout"
                >
                  <LogOut size={14} />
                </button>
              </div>
            )}
          </div>
        )}

        {/* Database indicator */}
        <div className="border-t border-white/[0.06] pt-2.5">
          {mounted && isCollapsed ? (
            <div className="flex justify-center">
              <span
                className={`w-2 h-2 rounded-full ${dbConnected ? "bg-emerald-400" : "bg-amber-400"}`}
                title={dbConnected ? "Database connected" : "Local mode"}
              />
            </div>
          ) : (
            <div className="flex items-center justify-between px-2 py-1 text-[11px] font-mono text-slate-400">
              <div className="flex items-center gap-1.5">
                <span className={`w-1.5 h-1.5 rounded-full ${dbConnected ? "bg-emerald-400" : "bg-amber-400"}`} />
                <span>{dbConnected ? "Database online" : "Local mode"}</span>
              </div>
              <span className="text-slate-500">M3</span>
            </div>
          )}
        </div>
      </aside>
    </>
  );
}
