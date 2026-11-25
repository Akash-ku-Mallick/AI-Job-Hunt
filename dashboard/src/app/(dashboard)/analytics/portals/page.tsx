"use client";

import React from "react";
import PortalPerformanceGrid from "@/components/analytics/PortalPerformanceGrid";
import { useAnalytics } from "@/components/analytics/AnalyticsContext";

export default function PortalsAnalyticsPage() {
  const { range, startDate, endDate } = useAnalytics();
  return (
    <PortalPerformanceGrid
      range={range}
      startDate={startDate}
      endDate={endDate}
    />
  );
}
