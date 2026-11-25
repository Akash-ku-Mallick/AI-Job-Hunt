"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { History, Sparkles, UserPlus } from "lucide-react";
import PageHeader from "@/components/ui/PageHeader";

export default function ReferralProgramHeader() {
  const pathname = usePathname();
  const activeTab = pathname === "/referral-program/history" ? "history" : "new";

  const tabClass = (active: boolean) =>
    `flex items-center gap-2 px-3 py-2 border-b-2 text-xs font-bold transition-all ${
      active ? "border-teal-400 text-white" : "border-transparent text-slate-400 hover:text-slate-200"
    }`;

  return (
    <PageHeader
      title="Referral Management Program"
      icon={UserPlus}
      description={
        <>
          Scrape referee profiles via <code className="text-teal-400 font-mono">browser-act</code>, research org referral policy requirements, and synthesize personalized referral pitches via local LLM.
        </>
      }
    >
      <nav className="flex items-center gap-1 -mb-px">
        <Link href="/referral-program" className={tabClass(activeTab === "new")}>
          <Sparkles className="w-3.5 h-3.5" />
          <span>New Referral</span>
        </Link>
        <Link href="/referral-program/history" className={tabClass(activeTab === "history")}>
          <History className="w-3.5 h-3.5" />
          <span>Referral History</span>
        </Link>
      </nav>
    </PageHeader>
  );
}
