"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Sparkles, FileSearch, History, Sliders } from "lucide-react";
import PageHeader from "@/components/ui/PageHeader";

export default function JdAutomationHeader() {
  const pathname = usePathname();
  const activeTab = pathname === "/jd-automation/history" ? "history" : pathname === "/jd-automation/config" ? "config" : "analyze";

  const tabClass = (active: boolean) =>
    `flex items-center gap-2 px-3 py-2 -mb-px border-b-2 text-xs font-bold transition-all ${
      active
        ? "border-amber-400 text-amber-400"
        : "border-transparent text-slate-400 hover:text-slate-200"
    }`;

  return (
    <PageHeader
      title="JD to Apply Automation"
      icon={Sparkles}
      description="Parse job descriptions, score CV matches, research companies, draft outreach, and keep sent history for follow-ups."
    >
      {/* Route Switcher Tabs */}
      <nav className="flex items-center gap-1">
        <Link href="/jd-automation" className={tabClass(activeTab === "analyze")}>
          <FileSearch size={15} />
          <span>Analyze & Outreach</span>
        </Link>
        <Link href="/jd-automation/history" className={tabClass(activeTab === "history")}>
          <History size={15} />
          <span>History & Follow-Up</span>
        </Link>
        <Link href="/jd-automation/config" className={tabClass(activeTab === "config")}>
          <Sliders size={15} />
          <span>Outreach Config</span>
        </Link>
      </nav>
    </PageHeader>
  );
}
