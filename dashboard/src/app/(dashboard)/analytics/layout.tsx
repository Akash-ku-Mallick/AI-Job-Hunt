"use client";

import React, { Suspense } from "react";
import PageHeader from "@/components/ui/PageHeader";
import { BarChart3 } from "lucide-react";
import { AnalyticsProvider, useAnalytics } from "@/components/analytics/AnalyticsContext";
import AnalyticsHeader from "@/components/analytics/AnalyticsHeader";
import AnalyticsTabNav from "@/components/analytics/AnalyticsTabNav";
import AnalyticsSkeleton from "@/components/analytics/AnalyticsSkeleton";

function AnalyticsHeaderWrapper() {
  const {
    range,
    setRange,
    startDate,
    setStartDate,
    endDate,
    setEndDate,
    loading,
    refreshOverview,
    exportCsv,
  } = useAnalytics();

  return (
    <AnalyticsHeader
      range={range}
      setRange={setRange}
      startDate={startDate}
      setStartDate={setStartDate}
      endDate={endDate}
      setEndDate={setEndDate}
      onRefresh={refreshOverview}
      loading={loading}
      onExportCsv={exportCsv}
    />
  );
}

export default function AnalyticsLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className="min-h-screen bg-[var(--background)] text-slate-100 font-sans antialiased">
      <PageHeader
        title="Analytics & Intelligence Suite"
        icon={BarChart3}
        description="Multi-portal ingestion conversion, company spam detection, recruiter outreach, and machine efficiency."
      />

      <div className="p-4 sm:p-6 lg:p-8">
        <div className="max-w-7xl mx-auto space-y-6">
          <Suspense fallback={<div className="h-20 bg-[#141720] rounded-xl animate-pulse" />}>
            <AnalyticsProvider>
              {/* Persistent Header with Date Range Presets and CSV Export */}
              <AnalyticsHeaderWrapper />

              {/* 7-Tab Navigation Bar with Link routes */}
              <AnalyticsTabNav />

              {/* Dedicated Subpage Route Content with Loading Skeleton Boundary */}
              <div className="transition-all duration-300 min-h-[400px]">
                <Suspense fallback={<AnalyticsSkeleton />}>
                  {children}
                </Suspense>
              </div>
            </AnalyticsProvider>
          </Suspense>
        </div>
      </div>
    </main>
  );
}
