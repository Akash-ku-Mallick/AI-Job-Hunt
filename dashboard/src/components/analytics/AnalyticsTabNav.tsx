"use client";

import React, { useTransition } from "react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import {
  TrendingUp,
  Globe,
  Building2,
  Users,
  Calendar,
  Cpu,
  Brain,
  ListOrdered,
  Loader2,
} from "lucide-react";
import { useAnalytics } from "./AnalyticsContext";

export const ANALYTICS_TABS = [
  { href: "/analytics", label: "Lifecycle Funnel", icon: TrendingUp, exact: true },
  { href: "/analytics/queue", label: "Qualified Queue (300+)", icon: ListOrdered },
  { href: "/analytics/portals", label: "Portal CQI Leaderboard", icon: Globe },
  { href: "/analytics/companies", label: "Company & Spam Intelligence", icon: Building2 },
  { href: "/analytics/recruiters", label: "Outreach Success & Recruiters", icon: Users },
  { href: "/analytics/activity", label: "User Activity & Velocity", icon: Calendar },
  { href: "/analytics/efficiency", label: "Scraper & Machine Efficiency", icon: Cpu },
  { href: "/analytics/ai-quality", label: "AI Quality & Accuracy", icon: Brain },
] as const;

export default function AnalyticsTabNav() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { range, startDate, endDate } = useAnalytics();
  const [isPending, startTransition] = useTransition();

  const queryString = searchParams.toString();

  return (
    <div className="flex items-center gap-1.5 overflow-x-auto pb-2 border-b border-white/[0.08] scrollbar-none">
      {ANALYTICS_TABS.map((tab) => {
        const Icon = tab.icon;
        const isActive =
          "exact" in tab && tab.exact
            ? pathname === tab.href
            : pathname === tab.href || pathname.startsWith(tab.href + "/");

        const targetUrl = queryString ? `${tab.href}?${queryString}` : tab.href;

        return (
          <Link
            key={tab.href}
            href={targetUrl}
            className={`flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-medium whitespace-nowrap transition-all ${isActive
              ? "bg-blue-600 text-white shadow-md font-semibold"
              : "text-slate-400 hover:text-slate-200 hover:bg-white/[0.04]"
              }`}
          >
            <Icon className="w-3.5 h-3.5" />
            <span>{tab.label}</span>
          </Link>
        );
      })}
    </div>
  );
}
