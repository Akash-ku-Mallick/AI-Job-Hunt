"use client";

import Link from "next/link";
import { ArrowLeft, Building2, User, Calendar, ShieldCheck, Clock } from "lucide-react";
import { ReferralRecord } from "@/lib/store/api/referralApi";

export default function ReferralHeader({ referral }: { referral: ReferralRecord }) {
  const getStatusBadge = (status: string) => {
    switch (status) {
      case "Reached":
        return "bg-blue-500/10 border-blue-500/40 text-blue-400";
      case "Followed Back":
        return "bg-emerald-500/10 border-emerald-500/40 text-emerald-400";
      case "Scrapped":
      default:
        return "bg-amber-500/10 border-amber-500/40 text-amber-400";
    }
  };

  // Display-only label mapping; the stored status value ("Scrapped") is left
  // untouched, only how it's shown to the user is corrected.
  const getStatusLabel = (status: string) => (status === "Scrapped" ? "Scraped" : status);

  return (
    <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-5 shadow-xl space-y-3">
      <div className="flex items-center justify-between">
        <Link
          href="/referral-program/history"
          className="inline-flex items-center gap-2 text-xs font-bold text-slate-400 hover:text-white transition-colors"
        >
          <ArrowLeft className="w-4 h-4 text-teal-400" />
          <span>Back to Referral History</span>
        </Link>
        <span className={`text-xs font-mono font-bold px-3 py-1 rounded-full border ${getStatusBadge(referral.status)}`}>
          Status: {getStatusLabel(referral.status)}
        </span>
      </div>

      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pt-1">
        <div>
          <h1 className="text-2xl font-black text-white tracking-tight flex items-center gap-2">
            <span>{referral.jobTitle}</span>
            <span className="text-slate-500 text-lg font-normal">@</span>
            <span className="text-teal-400">{referral.company}</span>
          </h1>
          <p className="text-xs text-slate-400 flex items-center gap-3 mt-1 font-mono">
            <span className="flex items-center gap-1">
              <User className="w-3.5 h-3.5 text-cyan-400" />
              {referral.refereeProfile?.name || "LinkedIn Contact"}
            </span>
            <span>•</span>
            <span className="flex items-center gap-1">
              <Clock className="w-3.5 h-3.5 text-slate-500" />
              Updated {new Date(referral.updatedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
            </span>
          </p>
        </div>
      </div>
    </div>
  );
}
