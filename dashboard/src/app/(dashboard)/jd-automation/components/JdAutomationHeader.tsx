"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { FileSearch, History, Sliders } from "lucide-react";
import PageHeader from "@/components/ui/PageHeader";

export default function JdAutomationHeader() {
  const pathname = usePathname();
  const activeTab = pathname === "/jd-automation/history" ? "history" : pathname === "/jd-automation/config" ? "config" : "analyze";

  const tabClass = (active: boolean) =>
    `flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
      active
        ? "bg-white/[0.08] text-white border border-white/[0.1]"
        : "text-slate-400 hover:text-slate-200 hover:bg-white/[0.03] border border-transparent"
    }`;

  return (
    <PageHeader
      title="JD automation"
      icon={FileSearch}
      description="Parse job descriptions, score qualifications, research companies, and draft tailored outreach."
    >
      {/* Route Switcher Tabs */}
      <nav className="flex items-center gap-1.5">
        <Link href="/jd-automation" className={tabClass(activeTab === "analyze")}>
          <FileSearch size={14} />
          <span>Analyze & outreach</span>
        </Link>
        <Link href="/jd-automation/history" className={tabClass(activeTab === "history")}>
          <History size={14} />
          <span>History & follow-up</span>
        </Link>
        <Link href="/jd-automation/config" className={tabClass(activeTab === "config")}>
          <Sliders size={14} />
          <span>Outreach config</span>
        </Link>
      </nav>
    </PageHeader>
  );
}
