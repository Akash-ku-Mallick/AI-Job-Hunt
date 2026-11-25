"use client";

import React from "react";
import MachineEfficiencyTelemetry from "@/components/analytics/MachineEfficiencyTelemetry";
import { useAnalytics } from "@/components/analytics/AnalyticsContext";

export default function EfficiencyAnalyticsPage() {
  const { range, startDate, endDate } = useAnalytics();
  return (
    <MachineEfficiencyTelemetry
      range={range}
      startDate={startDate}
      endDate={endDate}
    />
  );
}
