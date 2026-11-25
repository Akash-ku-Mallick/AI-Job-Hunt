"use client";

import Link from "next/link";
import { ArrowLeft, Briefcase, User, Clock } from "lucide-react";
import { ReferralRecord } from "@/lib/store/api/referralApi";
import PageHeader from "@/components/ui/PageHeader";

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
    <PageHeader
      title={`${referral.jobTitle} @ ${referral.company}`}
      icon={Briefcase}
      badge={
        <span className={`shrink-0 text-xs font-mono font-bold px-2.5 py-0.5 rounded-full border ${getStatusBadge(referral.status)}`}>
          Status: {getStatusLabel(referral.status)}
        </span>
      }
      description={
        <span className="inline-flex items-center gap-3 font-mono">
          <span className="inline-flex items-center gap-1">
            <User className="w-3.5 h-3.5 text-cyan-400" />
            {referral.refereeProfile?.name || "LinkedIn Contact"}
          </span>
          <span>•</span>
          <span className="inline-flex items-center gap-1">
            <Clock className="w-3.5 h-3.5 text-slate-500" />
            Updated {new Date(referral.updatedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
          </span>
        </span>
      }
      actions={
        <Link
          href="/referral-program/history"
          className="inline-flex items-center gap-2 text-xs font-bold text-slate-400 hover:text-white transition-colors"
        >
          <ArrowLeft className="w-4 h-4 text-teal-400" />
          <span>Back to Referral History</span>
        </Link>
      }
    />
  );
}
