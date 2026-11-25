"use client";

import React from "react";
import JobLifecycleFunnel from "@/components/analytics/JobLifecycleFunnel";
import { useAnalytics } from "@/components/analytics/AnalyticsContext";

export default function AnalyticsOverviewPage() {
  const { overviewData, loading } = useAnalytics();
  return <JobLifecycleFunnel data={overviewData} loading={loading} />;
}
