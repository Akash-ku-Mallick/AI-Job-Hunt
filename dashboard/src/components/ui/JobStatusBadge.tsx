import React from "react";
import { getJobStatusInfo, JobStatus } from "@/types/jobStatus";

interface JobStatusBadgeProps {
  status?: JobStatus | string | null;
  className?: string;
  showDot?: boolean;
  size?: "xs" | "sm" | "md";
}

export function JobStatusBadge({
  status,
  className = "",
  showDot = true,
  size = "xs",
}: JobStatusBadgeProps) {
  const { label, badgeClasses, dotClass } = getJobStatusInfo(status);

  const sizeClasses =
    size === "xs"
      ? "text-[10px] px-2 py-0.5"
      : size === "sm"
      ? "text-xs px-2.5 py-1"
      : "text-sm px-3 py-1.5";

  return (
    <span
      className={`inline-flex items-center gap-1.5 font-mono font-bold tracking-wider rounded-full border transition-all ${sizeClasses} ${badgeClasses} ${className}`}
    >
      {showDot && <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${dotClass}`} />}
      <span className="truncate">{label}</span>
    </span>
  );
}

export default JobStatusBadge;
