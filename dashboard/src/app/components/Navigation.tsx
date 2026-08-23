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
  Database
} from "lucide-react";
import { useState, useEffect } from "react";

export default function Navigation() {
  const pathname = usePathname();
  const [dbConnected, setDbConnected] = useState<boolean>(true);

  useEffect(() => {
    fetch("/api/hr-contacts?limit=1")
      .then(res => res.json())
      .then(data => setDbConnected(!!data.dbConnected))
      .catch(() => setDbConnected(false));
  }, []);

  const navItems = [
    { href: "/", label: "Jobs", icon: Briefcase, activeColor: "bg-indigo-600/20 text-indigo-400 border-indigo-500/40" },
    { href: "/profile", label: "Profile", icon: User, activeColor: "bg-cyan-600/20 text-cyan-400 border-cyan-500/40" },
    { href: "/configs", label: "Configs", icon: Settings2, activeColor: "bg-slate-700/60 text-slate-200 border-slate-600" },
    { href: "/scraper", label: "Scraper", icon: SearchCode, activeColor: "bg-blue-600/20 text-blue-400 border-blue-500/40" },
    { href: "/hr-pipeline", label: "HR Pipeline", icon: Users, activeColor: "bg-emerald-600/20 text-emerald-400 border-emerald-500/40" },
    { href: "/activity", label: "Activity Calendar", icon: Calendar, activeColor: "bg-purple-600/20 text-purple-400 border-purple-500/40" },
    { href: "/jd-automation", label: "JD Automation", icon: Sparkles, activeColor: "bg-amber-600/20 text-amber-400 border-amber-500/40" },
  ];

  return (
    <header className="sticky top-0 z-50 bg-slate-900/90 border-b border-slate-800/80 backdrop-blur-md px-4 sm:px-6 lg:px-8 py-3 shadow-xl">
      <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-3">
        
        {/* App Logo & Brand */}
        <Link href="/" className="flex items-center gap-2.5 group">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-indigo-600 via-blue-600 to-emerald-500 p-0.5 shadow-md shadow-indigo-600/30 group-hover:scale-105 transition-transform">
            <div className="w-full h-full bg-slate-900 rounded-[10px] flex items-center justify-center">
              <Sparkles className="w-5 h-5 text-indigo-400 group-hover:rotate-12 transition-transform" />
            </div>
          </div>
          <div>
            <span className="font-extrabold text-white text-base tracking-tight group-hover:text-indigo-300 transition-colors">
              AI Job Hunt Agent
            </span>
            <span className="hidden sm:inline-block text-[10px] font-mono text-slate-500 ml-2 px-1.5 py-0.5 rounded bg-slate-800 border border-slate-700">
              v2.0 M3
            </span>
          </div>
        </Link>

        {/* Material 3 Segmented Navigation Pills */}
        <nav className="flex flex-wrap items-center gap-1.5 bg-slate-950/80 p-1.5 rounded-full border border-slate-800 shadow-inner">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full text-xs font-semibold transition-all duration-200 active:scale-95 ${
                  isActive
                    ? `${item.activeColor} border shadow-md font-bold`
                    : "text-slate-400 hover:text-slate-200 hover:bg-slate-800/60 border border-transparent"
                }`}
              >
                <Icon size={15} />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>

        {/* Live System Status Badge */}
        <div className="hidden lg:flex items-center gap-2">
          <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold border font-mono ${
            dbConnected
              ? "bg-emerald-950/80 text-emerald-400 border-emerald-800/80"
              : "bg-amber-950/80 text-amber-400 border-amber-800/80"
          }`}>
            <Database size={11} />
            {dbConnected ? "MongoDB Active" : "Fallback Local"}
          </span>
        </div>

      </div>
    </header>
  );
}
