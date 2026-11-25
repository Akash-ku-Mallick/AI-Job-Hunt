"use client";

import React from "react";
import CompanySpamTable from "@/components/analytics/CompanySpamTable";
import { useAnalytics } from "@/components/analytics/AnalyticsContext";

export default function CompaniesAnalyticsPage() {
  const { range, startDate, endDate } = useAnalytics();
  return (
    <CompanySpamTable
      range={range}
      startDate={startDate}
      endDate={endDate}
    />
  );
}
