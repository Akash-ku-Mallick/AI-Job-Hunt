"use client";

import React, { createContext, useContext, useState, useEffect, useCallback } from "react";
import { useSearchParams, useRouter, usePathname } from "next/navigation";
import { OverviewAnalyticsResponse } from "@/lib/analytics/aggregations";

interface AnalyticsContextType {
  range: string;
  setRange: (r: string) => void;
  startDate: string;
  setStartDate: (d: string) => void;
  endDate: string;
  setEndDate: (d: string) => void;
  overviewData: OverviewAnalyticsResponse | null;
  loading: boolean;
  refreshKey: number;
  refreshOverview: () => void;
  exportCsv: () => void;
}

const AnalyticsContext = createContext<AnalyticsContextType | undefined>(undefined);

export function AnalyticsProvider({ children }: { children: React.ReactNode }) {
  const searchParams = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();

  const initialRange = searchParams.get("range") || "30d";
  const initialStart = searchParams.get("startDate") || "";
  const initialEnd = searchParams.get("endDate") || "";

  const [range, setRangeState] = useState<string>(initialRange);
  const [startDate, setStartDateState] = useState<string>(initialStart);
  const [endDate, setEndDateState] = useState<string>(initialEnd);
  const [overviewData, setOverviewData] = useState<OverviewAnalyticsResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [refreshKey, setRefreshKey] = useState<number>(0);

  // Sync state with URL without full reload
  const updateUrl = useCallback(
    (newRange: string, newStart: string, newEnd: string) => {
      const params = new URLSearchParams(searchParams.toString());
      if (newRange) params.set("range", newRange);
      if (newRange === "custom" && newStart && newEnd) {
        params.set("startDate", newStart);
        params.set("endDate", newEnd);
      } else {
        params.delete("startDate");
        params.delete("endDate");
      }
      const newQuery = params.toString();
      const newUrl = newQuery ? `${pathname}?${newQuery}` : pathname;
      window.history.replaceState(null, "", newUrl);
    },
    [pathname, searchParams]
  );

  const setRange = (r: string) => {
    setRangeState(r);
    updateUrl(r, startDate, endDate);
  };

  const setStartDate = (d: string) => {
    setStartDateState(d);
    updateUrl("custom", d, endDate);
  };

  const setEndDate = (d: string) => {
    setEndDateState(d);
    updateUrl("custom", startDate, d);
  };

  const fetchOverview = useCallback(async () => {
    setLoading(true);
    let url = `/api/analytics/overview?range=${range}`;
    if (range === "custom" && startDate && endDate) {
      url += `&startDate=${startDate}&endDate=${endDate}`;
    }
    try {
      const res = await fetch(url);
      const json = await res.json();
      if (json.success && json.data) {
        setOverviewData(json.data);
      }
    } catch (err) {
      console.error("Error loading overview analytics:", err);
    } finally {
      setLoading(false);
    }
  }, [range, startDate, endDate]);

  useEffect(() => {
    fetchOverview();
  }, [fetchOverview, refreshKey]);

  const refreshOverview = () => {
    setRefreshKey((prev) => prev + 1);
  };

  const exportCsv = () => {
    if (!overviewData) return;
    const rows = [
      ["Metric", "Value"],
      ["Date Range", overviewData.dateRange.label],
      ["Total Ingested", overviewData.kpis.ingestedCount],
      ["AI Qualified Jobs", overviewData.kpis.qualifiedCount],
      ["Qualification Rate %", `${overviewData.kpis.qualificationRate}%`],
      ["Candidate Rejections", overviewData.kpis.candidateRejectedCount],
      ["Candidate Rejection Rate %", `${overviewData.kpis.candidateRejectionRate}%`],
      ["Operational Cleanups", overviewData.kpis.operationalDeletedCount],
      ["Outreach Sent", overviewData.kpis.outreachSentCount],
      ["Outreach Coverage %", `${overviewData.kpis.outreachCoverage}%`],
      ["Inbound Replies", overviewData.kpis.repliesCount],
      ["Response Rate %", `${overviewData.kpis.responseRate}%`],
      ["Offers / Invites", overviewData.kpis.offersCount],
      ["Wall-Clock Minutes", overviewData.machineEfficiency.wallClockMinutes],
      ["Yield Ratio (jobs/min)", overviewData.machineEfficiency.scrapedYieldRatio],
      [],
      ["Portal", "Jobs", "Percentage", "Qualified", "Outreach", "Avg Score"],
      ...overviewData.portalShare.map((p) => [
        p.displayName,
        p.count,
        `${p.percentage}%`,
        p.qualifiedCount,
        p.outreachCount,
        `${p.avgScore}%`,
      ]),
    ];

    const csvContent =
      "data:text/csv;charset=utf-8," +
      rows.map((e) => e.map((val) => `"${val}"`).join(",")).join("\n");

    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", `job_hunt_analytics_${range}_${Date.now()}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <AnalyticsContext.Provider
      value={{
        range,
        setRange,
        startDate,
        setStartDate,
        endDate,
        setEndDate,
        overviewData,
        loading,
        refreshKey,
        refreshOverview,
        exportCsv,
      }}
    >
      {children}
    </AnalyticsContext.Provider>
  );
}

export function useAnalytics() {
  const context = useContext(AnalyticsContext);
  if (!context) {
    throw new Error("useAnalytics must be used within an AnalyticsProvider");
  }
  return context;
}
