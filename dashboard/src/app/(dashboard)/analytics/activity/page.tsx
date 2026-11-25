"use client";

import React from "react";
import UserActivityHeatmap from "@/components/analytics/UserActivityHeatmap";
import { useAnalytics } from "@/components/analytics/AnalyticsContext";

export default function ActivityAnalyticsPage() {
  const { range, startDate, endDate } = useAnalytics();
  return (
    <UserActivityHeatmap
      range={range}
      startDate={startDate}
      endDate={endDate}
    />
  );
}
