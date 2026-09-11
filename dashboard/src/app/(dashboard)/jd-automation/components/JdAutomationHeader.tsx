"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Sparkles, FileSearch, History } from "lucide-react";

export default function JdAutomationHeader() {
  const pathname = usePathname();
  const activeTab = pathname === "/jd-automation/history" ? "history" : "analyze";

  return (
    <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 border-b border-slate-800/60 pb-6">
      <div>
        <div className="flex items-center gap-2.5">
          <div className="p-2 rounded-xl bg-amber-500/10 border border-amber-500/20 text-amber-400">
            <Sparkles className="w-6 h-6" />
          </div>
          <h1 className="text-3xl font-extrabold tracking-tight text-white sm:text-4xl bg-gradient-to-r from-white via-slate-200 to-amber-400 bg-clip-text text-transparent">
            JD to Apply Automation
          </h1>
        </div>
        <p className="mt-2 text-sm sm:text-base text-slate-400 max-w-2xl">
          Parse job descriptions, score CV matches, research target companies, draft outreach pitches, and maintain complete sent history for follow-ups.
        </p>
      </div>

      {/* Route Switcher Tabs */}
      <div className="flex items-center bg-slate-900/60 p-1.5 rounded-2xl border border-slate-800/80 shrink-0">
        <Link
          href="/jd-automation"
          className={`flex items-center gap-2 px-5 py-2.5 rounded-xl text-xs font-extrabold transition-all ${
            activeTab === "analyze"
              ? "bg-amber-500/20 text-amber-400 border border-amber-500/40 shadow-lg shadow-amber-500/10"
              : "text-slate-400 hover:text-slate-200"
          }`}
        >
          <FileSearch size={15} />
          <span>Analyze & Outreach</span>
        </Link>
        <Link
          href="/jd-automation/history"
          className={`flex items-center gap-2 px-5 py-2.5 rounded-xl text-xs font-extrabold transition-all ${
            activeTab === "history"
              ? "bg-amber-500/20 text-amber-400 border border-amber-500/40 shadow-lg shadow-amber-500/10"
              : "text-slate-400 hover:text-slate-200"
          }`}
        >
          <History size={15} />
          <span>History & Follow-Up</span>
        </Link>
      </div>
    </div>
  );
}
