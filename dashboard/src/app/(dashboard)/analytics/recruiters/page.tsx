"use client";

import React from "react";
import RecruiterIntelligence from "@/components/analytics/RecruiterIntelligence";
import { useAnalytics } from "@/components/analytics/AnalyticsContext";

export default function RecruitersAnalyticsPage() {
  const { range, startDate, endDate } = useAnalytics();
  return (
    <RecruiterIntelligence
      range={range}
      startDate={startDate}
      endDate={endDate}
    />
  );
}
