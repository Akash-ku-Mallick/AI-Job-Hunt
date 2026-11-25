"use client";

import React from "react";
import AiQualityAccuracy from "@/components/analytics/AiQualityAccuracy";
import { useAnalytics } from "@/components/analytics/AnalyticsContext";

export default function AiQualityAnalyticsPage() {
  const { range, startDate, endDate } = useAnalytics();
  return (
    <AiQualityAccuracy
      range={range}
      startDate={startDate}
      endDate={endDate}
    />
  );
}
