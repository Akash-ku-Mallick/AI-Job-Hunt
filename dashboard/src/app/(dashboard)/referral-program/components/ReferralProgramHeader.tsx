"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { History, Sparkles, UserPlus } from "lucide-react";

export default function ReferralProgramHeader() {
  const pathname = usePathname();
  const activeTab = pathname === "/referral-program/history" ? "history" : "new";

  return (
    <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-slate-900/80 border border-slate-800 rounded-2xl p-6 shadow-xl backdrop-blur-md">
      <div className="space-y-1">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-xl bg-teal-500/10 border border-teal-500/30 text-teal-400">
            <UserPlus className="w-6 h-6" />
          </div>
          <h1 className="text-2xl font-black text-white tracking-tight">
            Referral Management Program
          </h1>
        </div>
        <p className="text-sm text-slate-400 max-w-2xl">
          Scrape referee profiles via <code className="text-teal-400 font-mono">browser-act</code>, research org referral policy requirements, and synthesize personalized referral pitches via local LLM.
        </p>
      </div>

      {/* Navigation Tabs */}
      <div className="flex items-center gap-2 bg-slate-950 p-1.5 rounded-xl border border-slate-800">
        <Link
          href="/referral-program"
          className={`flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-bold transition-all ${
            activeTab === "new"
              ? "bg-teal-600 text-white shadow-lg shadow-teal-600/30"
              : "text-slate-400 hover:text-slate-200"
          }`}
        >
          <Sparkles className="w-3.5 h-3.5" />
          <span>New Referral</span>
        </Link>
        <Link
          href="/referral-program/history"
          className={`flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-bold transition-all ${
            activeTab === "history"
              ? "bg-teal-600 text-white shadow-lg shadow-teal-600/30"
              : "text-slate-400 hover:text-slate-200"
          }`}
        >
          <History className="w-3.5 h-3.5" />
          <span>Referral History</span>
        </Link>
      </div>
    </div>
  );
}
