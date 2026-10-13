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
  Sparkles,
  Database,
  Globe,
  Menu,
  X,
  ChevronLeft,
  ChevronRight,
  LogOut,
  ShieldCheck,
  Bot,
  Send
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
    // Fire the logout request and redirect immediately - client auth state
    // is cleared optimistically (see authApi.logout), and the redirect
    // shouldn't wait on the server's cookie/session-revocation round trip.
    logoutApi();
    toast.success("Logged out successfully");
    router.push("/login");
  };

  const navItems = [
    { href: "/", label: "Jobs", icon: Briefcase, activeColor: "bg-indigo-600/20 text-indigo-400 border-indigo-500/40" },
    { href: "/scraper", label: "Scraper", icon: SearchCode, activeColor: "bg-blue-600/20 text-blue-400 border-blue-500/40" },
    { href: "/jd-automation", label: "JD Automation", icon: Sparkles, activeColor: "bg-amber-600/20 text-amber-400 border-amber-500/40" },
    { href: "/automation", label: "Automation", icon: Bot, activeColor: "bg-violet-600/20 text-violet-400 border-violet-500/40" },
    { href: "/hr-pipeline", label: "HR Pipeline", icon: Users, activeColor: "bg-emerald-600/20 text-emerald-400 border-emerald-500/40" },
    { href: "/hr-pipeline/outreach", label: "Cold Outreach", icon: Send, activeColor: "bg-emerald-600/20 text-emerald-400 border-emerald-500/40", matchPrefix: true },
    { href: "/referral-program", label: "Referral Program", icon: UserPlus, activeColor: "bg-teal-600/20 text-teal-400 border-teal-500/40" },
    { href: "/activity", label: "Activity Calendar", icon: Calendar, activeColor: "bg-purple-600/20 text-purple-400 border-purple-500/40" },
    { href: "/profile", label: "Profile", icon: User, activeColor: "bg-cyan-600/20 text-cyan-400 border-cyan-500/40" },
    { href: "/integrations", label: "Portals & Accounts", icon: Globe, activeColor: "bg-indigo-600/20 text-indigo-400 border-indigo-500/40" },
    { href: "/configs", label: "Configs", icon: Settings2, activeColor: "bg-slate-700/60 text-slate-200 border-slate-600" },
  ];

  const sidebarWidthClass = mounted && isCollapsed ? "w-20" : "w-64";

  return (
    <>
      {/* ---------------- MOBILE TOP HEADER ---------------- */}
      <header className="md:hidden sticky top-0 z-40 w-full flex items-center justify-between bg-slate-900/90 border-b border-slate-800/80 backdrop-blur-md px-4 py-3.5 shadow-xl">
        <Link href="/" className="flex items-center gap-2 group">
          <div className="w-8 h-8 rounded-lg bg-gradient-to-tr from-indigo-600 via-blue-600 to-emerald-500 p-0.5 shadow-md shadow-indigo-600/30">
            <div className="w-full h-full bg-slate-900 rounded-[6px] flex items-center justify-center">
              <Sparkles className="w-4 h-4 text-indigo-400" />
            </div>
          </div>
          <span className="font-extrabold text-white text-sm tracking-tight">
            AI Job Hunt Agent
          </span>
        </Link>

        <div className="flex items-center gap-3">
          <span className={`w-2 h-2 rounded-full ${dbConnected ? "bg-emerald-500 animate-pulse" : "bg-amber-500"}`} />
          <button
            onClick={() => setIsMobileOpen(!isMobileOpen)}
            className="p-2 rounded-lg bg-slate-800 border border-slate-700 text-slate-200 hover:text-white transition-colors cursor-pointer"
          >
            {isMobileOpen ? <X size={18} /> : <Menu size={18} />}
          </button>
        </div>
      </header>

      {/* ---------------- MOBILE DRAWER OVERLAY ---------------- */}
      {isMobileOpen && (
        <div
          onClick={closeMobileSidebar}
          className="md:hidden fixed inset-0 z-40 bg-slate-950/60 backdrop-blur-sm transition-opacity duration-300"
        />
      )}

      {/* ---------------- MOBILE DRAWER MENU ---------------- */}
      <aside
        className={`md:hidden fixed top-0 bottom-0 left-0 z-50 w-64 bg-slate-900/95 border-r border-slate-800/80 flex flex-col p-5 shadow-2xl transition-transform duration-300 transform ${isMobileOpen ? "translate-x-0" : "-translate-x-full"
          }`}
      >
        <div className="flex items-center justify-between mb-6">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-gradient-to-tr from-indigo-600 via-blue-600 to-emerald-500 p-0.5">
              <div className="w-full h-full bg-slate-900 rounded-[6px] flex items-center justify-center">
                <Sparkles className="w-4 h-4 text-indigo-400" />
              </div>
            </div>
            <span className="font-extrabold text-white text-sm tracking-tight">AI Job Hunt</span>
          </div>
          <button onClick={closeMobileSidebar} className="text-slate-400 hover:text-white p-2" aria-label="Close menu">
            <X size={18} />
          </button>
        </div>

        {/* User Card (Mobile) */}
        {user && (
          <div className="mb-4 p-3 rounded-2xl bg-slate-950/80 border border-slate-800 flex items-center justify-between">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-xl bg-gradient-to-tr from-cyan-600 to-indigo-600 flex items-center justify-center font-bold text-white text-xs flex-shrink-0">
                {user.name ? user.name.charAt(0).toUpperCase() : "U"}
              </div>
              <div className="truncate">
                <p className="text-xs font-bold text-slate-200 truncate">{user.name || "User"}</p>
                <p className="text-[10px] text-cyan-400 font-mono">userType: {user.userType || "user"}</p>
              </div>
            </div>
            <button
              onClick={handleLogout}
              className="p-2 text-rose-400 hover:bg-rose-950/40 rounded-lg transition-colors cursor-pointer"
              title="Logout"
            >
              <LogOut size={16} />
            </button>
          </div>
        )}

        {/* Navigation Items (Mobile) */}
        <nav className="flex-1 flex flex-col gap-2 overflow-y-auto">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = pathname === item.href || ("matchPrefix" in item && item.matchPrefix && pathname.startsWith(item.href + "/"));
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={closeMobileSidebar}
                className={`flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-semibold transition-all duration-200 ${isActive
                  ? `${item.activeColor} border shadow-md font-bold`
                  : "text-slate-400 hover:text-slate-200 hover:bg-slate-800/60 border border-transparent"
                  }`}
              >
                <Icon size={18} />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>

        {/* Mobile Footer Status */}
        <div className="border-t border-slate-800/80 pt-4 mt-auto flex items-center justify-between text-xs font-mono text-slate-400">
          <span className="flex items-center gap-2">
            <span className={`w-2 h-2 rounded-full ${dbConnected ? "bg-emerald-500" : "bg-amber-500"}`} />
            {dbConnected ? "MongoDB Active" : "Offline / Local"}
          </span>
          <span className="text-[10px] text-slate-500">v2.0 M3</span>
        </div>
      </aside>

      {/* ---------------- DESKTOP SIDEBAR ---------------- */}
      <aside
        className={`hidden md:flex flex-col flex-shrink-0 min-h-screen bg-slate-900/60 border-r border-slate-800/80 p-4 transition-all duration-300 relative group z-30 ${sidebarWidthClass}`}
      >
        {/* Toggle Collapse Button */}
        <button
          onClick={toggleCollapse}
          className="absolute -right-3 top-7 w-6 h-6 rounded-full bg-slate-800 border border-slate-700 text-slate-400 hover:text-white flex items-center justify-center shadow-lg transition-transform hover:scale-110 active:scale-95 cursor-pointer z-50"
          title={isCollapsed ? "Expand sidebar" : "Collapse sidebar"}
        >
          {mounted && isCollapsed ? <ChevronRight size={14} /> : <ChevronLeft size={14} />}
        </button>

        {/* Logo & App Brand */}
        <div className="flex items-center gap-3 px-1 py-2 mb-4">
          <Link href="/" className="flex items-center gap-3 overflow-hidden">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-indigo-600 via-blue-600 to-emerald-500 p-0.5 shadow-lg shadow-indigo-600/30 flex-shrink-0">
              <div className="w-full h-full bg-slate-900 rounded-[10px] flex items-center justify-center">
                <Sparkles className="w-5 h-5 text-indigo-400" />
              </div>
            </div>

            <div className={`transition-all duration-300 ${mounted && isCollapsed ? "opacity-0 max-w-0 pointer-events-none translate-x-4" : "opacity-100 max-w-xs translate-x-0"
              }`}>
              <span className="font-extrabold text-white text-base tracking-tight whitespace-nowrap block">
                AI Job Hunt
              </span>
              <span className="text-[9px] font-mono text-cyan-400 block px-1.5 py-0.5 rounded bg-slate-800 border border-slate-700/60 w-fit mt-0.5 font-bold uppercase">
                userType: {user?.userType || "user"}
              </span>
            </div>
          </Link>
        </div>

        {/* Navigation Items */}
        <nav className="flex-1 flex flex-col gap-2 mt-2">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = pathname === item.href || ("matchPrefix" in item && item.matchPrefix && pathname.startsWith(item.href + "/"));
            const collapsedState = mounted && isCollapsed;

            return (
              <Link
                key={item.href}
                href={item.href}
                className={`relative group flex items-center rounded-xl text-sm font-semibold transition-all duration-200 active:scale-95 ${collapsedState ? "justify-center px-0 gap-0" : "px-3 gap-3.5"
                  } ${isActive
                    ? `${item.activeColor} border shadow-md font-bold`
                    : "text-slate-400 hover:text-slate-200 hover:bg-slate-800/60 border border-transparent"
                  }`}
              >
                <div className="flex-shrink-0 py-2.5">
                  <Icon size={18} />
                </div>

                {/* Item Label Text (hidden when collapsed) */}
                <span className={`transition-all duration-200 whitespace-nowrap ${collapsedState ? "opacity-0 max-w-0 pointer-events-none -translate-x-4" : "opacity-100 max-w-xs translate-x-0"
                  }`}>
                  {item.label}
                </span>

                {/* Tooltip on hover when collapsed */}
                {collapsedState && (
                  <div className="absolute left-full ml-3 px-3 py-1.5 bg-slate-950 border border-slate-800 rounded-lg text-xs font-semibold text-white shadow-xl opacity-0 group-hover:opacity-100 transition-opacity duration-200 whitespace-nowrap pointer-events-none z-50">
                    {item.label}
                  </div>
                )}
              </Link>
            );
          })}
        </nav>

        {/* User Card & Logout Button */}
        {user && (
          <div className="border-t border-slate-800/80 pt-3 pb-2 mt-auto">
            {mounted && isCollapsed ? (
              <div className="group relative flex justify-center">
                <button
                  onClick={handleLogout}
                  className="w-9 h-9 rounded-xl bg-slate-800 border border-slate-700 text-rose-400 hover:text-rose-300 hover:bg-rose-950/40 flex items-center justify-center transition-colors cursor-pointer"
                  title="Logout"
                >
                  <LogOut size={16} />
                </button>
                <div className="absolute bottom-2 left-full ml-3 px-3 py-1.5 bg-slate-950 border border-slate-800 rounded-lg text-xs font-semibold text-white shadow-xl opacity-0 group-hover:opacity-100 transition-opacity duration-200 whitespace-nowrap pointer-events-none z-50">
                  Logout ({user.email})
                </div>
              </div>
            ) : (
              <div className="flex items-center justify-between p-2 rounded-xl bg-slate-950/70 border border-slate-800">
                <div className="flex items-center gap-2 min-w-0">
                  <div className="w-8 h-8 rounded-lg bg-gradient-to-tr from-cyan-600 to-indigo-600 flex items-center justify-center font-extrabold text-white text-xs flex-shrink-0">
                    {user.name ? user.name.charAt(0).toUpperCase() : "U"}
                  </div>
                  <div className="truncate min-w-0">
                    <p className="text-xs font-bold text-slate-200 truncate">{user.name || "User"}</p>
                    <p className="text-[10px] text-slate-400 truncate">{user.email}</p>
                  </div>
                </div>
                <button
                  onClick={handleLogout}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-rose-950/40 transition-colors cursor-pointer"
                  title="Logout"
                >
                  <LogOut size={15} />
                </button>
              </div>
            )}
          </div>
        )}

        {/* System Status Footer */}
        <div className="border-t border-slate-800/80 pt-3">
          {mounted && isCollapsed ? (
            <div className="group relative flex justify-center">
              <button
                onClick={() => window.dispatchEvent(new CustomEvent('open-config-diagnostics'))}
                className={`flex items-center justify-center w-9 h-9 rounded-xl border transition-transform active:scale-95 cursor-pointer ${dbConnected
                ? "bg-emerald-950/80 text-emerald-400 border-emerald-800/80 animate-pulse"
                : "bg-amber-950/80 text-amber-400 border-amber-800/80"
                }`}>
                <Database size={16} />
              </button>

              <div className="absolute bottom-2 left-full ml-3 px-3 py-1.5 bg-slate-950 border border-slate-800 rounded-lg text-xs font-semibold text-white shadow-xl opacity-0 group-hover:opacity-100 transition-opacity duration-200 whitespace-nowrap pointer-events-none z-50">
                System: {dbConnected ? "MongoDB Active" : "Fallback Local"} (Click to Test)
              </div>
            </div>
          ) : (
            <button
              onClick={() => window.dispatchEvent(new CustomEvent('open-config-diagnostics'))}
              className={`w-full flex items-center justify-between px-3 py-1.5 rounded-xl border font-mono text-xs transition-all hover:brightness-110 active:scale-98 cursor-pointer ${dbConnected
              ? "bg-emerald-950/80 text-emerald-400 border-emerald-800/80"
              : "bg-amber-950/80 text-amber-400 border-amber-800/80"
              }`}>
              <div className="flex items-center gap-2">
                <Database size={13} className="flex-shrink-0" />
                <span className="whitespace-nowrap text-[11px]">
                  {dbConnected ? "MongoDB Active" : "Fallback Local"}
                </span>
              </div>
              <span className="text-[9px] uppercase tracking-wider bg-slate-900/80 px-1.5 py-0.5 rounded text-slate-400 border border-slate-800">
                Test
              </span>
            </button>
          )}
        </div>
      </aside>
    </>
  );
}
