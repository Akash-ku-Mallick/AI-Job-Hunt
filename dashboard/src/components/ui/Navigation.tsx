"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { 
  Briefcase, 
  Settings2, 
  User, 
  SearchCode, 
  Users, 
  Calendar,
  Sparkles,
  Database,
  Globe,
  Menu,
  X,
  ChevronLeft,
  ChevronRight
} from "lucide-react";
import { useState, useEffect } from "react";

export default function Navigation() {
  const pathname = usePathname();
  const [dbConnected, setDbConnected] = useState<boolean>(true);
  const [isCollapsed, setIsCollapsed] = useState<boolean>(false);
  const [isMobileOpen, setIsMobileOpen] = useState<boolean>(false);
  const [mounted, setMounted] = useState<boolean>(false);

  useEffect(() => {
    setMounted(true);
    // Load collapse state from localStorage
    const savedCollapse = localStorage.getItem("sidebar-collapsed");
    if (savedCollapse !== null) {
      setIsCollapsed(savedCollapse === "true");
    }

    fetch("/api/hr-contacts?limit=1")
      .then(res => res.json())
      .then(data => setDbConnected(!!data.dbConnected))
      .catch(() => setDbConnected(false));
  }, []);

  const toggleCollapse = () => {
    const nextState = !isCollapsed;
    setIsCollapsed(nextState);
    localStorage.setItem("sidebar-collapsed", String(nextState));
  };

  const closeMobileSidebar = () => {
    setIsMobileOpen(false);
  };

  const navItems = [
    { href: "/", label: "Jobs", icon: Briefcase, activeColor: "bg-indigo-600/20 text-indigo-400 border-indigo-500/40" },
    { href: "/integrations", label: "Portals & Accounts", icon: Globe, activeColor: "bg-indigo-600/20 text-indigo-400 border-indigo-500/40" },
    { href: "/profile", label: "Profile", icon: User, activeColor: "bg-cyan-600/20 text-cyan-400 border-cyan-500/40" },
    { href: "/configs", label: "Configs", icon: Settings2, activeColor: "bg-slate-700/60 text-slate-200 border-slate-600" },
    { href: "/scraper", label: "Scraper", icon: SearchCode, activeColor: "bg-blue-600/20 text-blue-400 border-blue-500/40" },
    { href: "/hr-pipeline", label: "HR Pipeline", icon: Users, activeColor: "bg-emerald-600/20 text-emerald-400 border-emerald-500/40" },
    { href: "/activity", label: "Activity Calendar", icon: Calendar, activeColor: "bg-purple-600/20 text-purple-400 border-purple-500/40" },
    { href: "/jd-automation", label: "JD Automation", icon: Sparkles, activeColor: "bg-amber-600/20 text-amber-400 border-amber-500/40" },
  ];

  // Render expanded width before mounting to minimize layout shift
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
            className="p-1.5 rounded-lg bg-slate-800 border border-slate-700 text-slate-200 hover:text-white transition-colors cursor-pointer"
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
        className={`md:hidden fixed top-0 bottom-0 left-0 z-50 w-64 bg-slate-900/95 border-r border-slate-800/80 flex flex-col p-5 shadow-2xl transition-transform duration-300 transform ${
          isMobileOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div className="flex items-center justify-between mb-8">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-gradient-to-tr from-indigo-600 via-blue-600 to-emerald-500 p-0.5">
              <div className="w-full h-full bg-slate-900 rounded-[6px] flex items-center justify-center">
                <Sparkles className="w-4 h-4 text-indigo-400" />
              </div>
            </div>
            <span className="font-extrabold text-white text-sm tracking-tight">AI Job Hunt</span>
          </div>
          <button 
            onClick={closeMobileSidebar}
            className="p-1 rounded-md text-slate-400 hover:text-white cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        <nav className="flex-1 flex flex-col gap-1.5">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={closeMobileSidebar}
                className={`flex items-center gap-3.5 px-4 py-2.5 rounded-xl text-sm font-semibold transition-all duration-200 ${
                  isActive
                    ? `${item.activeColor} border shadow-md font-bold`
                    : "text-slate-400 hover:text-slate-200 hover:bg-slate-800/55 border border-transparent"
                }`}
              >
                <Icon size={18} />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="mt-auto border-t border-slate-800/85 pt-4">
          <span className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-semibold border font-mono w-full ${
            dbConnected
              ? "bg-emerald-950/80 text-emerald-400 border-emerald-800/80"
              : "bg-amber-950/80 text-amber-400 border-amber-800/80"
          }`}>
            <Database size={12} />
            {dbConnected ? "MongoDB Active" : "Fallback Local"}
          </span>
        </div>
      </aside>

      {/* ---------------- DESKTOP SIDEBAR ---------------- */}
      <aside 
        className={`hidden md:flex flex-col h-screen sticky top-0 left-0 bg-slate-900/90 border-r border-slate-800/80 backdrop-blur-md p-4 transition-all duration-300 ease-in-out select-none flex-shrink-0 z-30 ${sidebarWidthClass}`}
      >
        {/* Toggle Button hovering over border */}
        <button 
          onClick={toggleCollapse}
          className="absolute top-8 -right-3 w-6 h-6 rounded-full bg-slate-800 border border-slate-700 text-slate-400 hover:text-slate-200 flex items-center justify-center shadow-md transition-transform duration-200 hover:scale-110 active:scale-95 z-50 cursor-pointer"
          title={isCollapsed ? "Expand Sidebar" : "Collapse Sidebar"}
        >
          {mounted && isCollapsed ? <ChevronRight size={14} /> : <ChevronLeft size={14} />}
        </button>

        {/* Brand Header */}
        <div className="flex items-center mb-8 mt-2 relative">
          <Link href="/" className={`flex items-center group overflow-hidden ${
            mounted && isCollapsed ? "justify-center gap-0 w-full" : "gap-2.5"
          }`}>
            <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-indigo-600 via-blue-600 to-emerald-500 p-0.5 shadow-md shadow-indigo-600/30 group-hover:scale-105 transition-transform flex-shrink-0">
              <div className="w-full h-full bg-slate-900 rounded-[10px] flex items-center justify-center">
                <Sparkles className="w-5 h-5 text-indigo-400 group-hover:rotate-12 transition-transform" />
              </div>
            </div>
            
            <div className={`transition-all duration-300 ${
              mounted && isCollapsed ? "opacity-0 max-w-0 pointer-events-none translate-x-4" : "opacity-100 max-w-xs translate-x-0"
            }`}>
              <span className="font-extrabold text-white text-base tracking-tight whitespace-nowrap block">
                AI Job Hunt
              </span>
              <span className="text-[9px] font-mono text-slate-500 block px-1 py-0.5 rounded bg-slate-800 border border-slate-700/60 w-fit mt-0.5">
                v2.0 M3
              </span>
            </div>
          </Link>
        </div>

        {/* Navigation Items */}
        <nav className="flex-1 flex flex-col gap-2 mt-4">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = pathname === item.href;
            const collapsedState = mounted && isCollapsed;
            
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`relative group flex items-center rounded-xl text-sm font-semibold transition-all duration-200 active:scale-95 ${
                  collapsedState ? "justify-center px-0 gap-0" : "px-3 gap-3.5"
                } ${
                  isActive
                    ? `${item.activeColor} border shadow-md font-bold`
                    : "text-slate-400 hover:text-slate-200 hover:bg-slate-800/60 border border-transparent"
                }`}
              >
                <div className="flex-shrink-0 py-2.5">
                  <Icon size={18} />
                </div>
                
                {/* Item Label Text (hidden when collapsed) */}
                <span className={`transition-all duration-200 whitespace-nowrap ${
                  collapsedState ? "opacity-0 max-w-0 pointer-events-none -translate-x-4" : "opacity-100 max-w-xs translate-x-0"
                }`}>
                  {item.label}
                </span>

                {/* CSS Tooltip on hover when collapsed */}
                {collapsedState && (
                  <div className="absolute left-full ml-3 px-3 py-1.5 bg-slate-950 border border-slate-800 rounded-lg text-xs font-semibold text-white shadow-xl opacity-0 group-hover:opacity-100 transition-opacity duration-200 whitespace-nowrap pointer-events-none z-50">
                    {item.label}
                  </div>
                )}
              </Link>
            );
          })}
        </nav>

        {/* System Status Footer */}
        <div className="border-t border-slate-800/80 pt-4 mt-auto">
          {mounted && isCollapsed ? (
            <div className="group relative flex justify-center">
              <span className={`flex items-center justify-center w-9 h-9 rounded-xl border ${
                dbConnected
                  ? "bg-emerald-950/80 text-emerald-400 border-emerald-800/80 animate-pulse"
                  : "bg-amber-950/80 text-amber-400 border-amber-800/80"
              }`}>
                <Database size={16} />
              </span>
              
              {/* Tooltip for Status when collapsed */}
              <div className="absolute bottom-2 left-full ml-3 px-3 py-1.5 bg-slate-950 border border-slate-800 rounded-lg text-xs font-semibold text-white shadow-xl opacity-0 group-hover:opacity-100 transition-opacity duration-200 whitespace-nowrap pointer-events-none z-50">
                System: {dbConnected ? "MongoDB Active" : "Fallback Local"}
              </div>
            </div>
          ) : (
            <div className={`flex items-center gap-2 px-3 py-2 rounded-xl border font-mono text-xs ${
              dbConnected
                ? "bg-emerald-950/80 text-emerald-400 border-emerald-800/80"
                : "bg-amber-950/80 text-amber-400 border-amber-800/80"
            }`}>
              <Database size={14} className="flex-shrink-0" />
              <span className="whitespace-nowrap transition-all duration-300">
                {dbConnected ? "MongoDB Active" : "Fallback Local"}
              </span>
            </div>
          )}
        </div>
      </aside>
    </>
  );
}
