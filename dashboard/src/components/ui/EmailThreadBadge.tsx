"use client";

import React from "react";
import { SerializedEmailThread } from "@/app/lib/emailThreads";

interface EmailThreadBadgeProps {
  thread?: SerializedEmailThread | null;
  status?: string;
  score?: number | null;
  outcome?: string;
  smtpCode?: string | null;
  compact?: boolean;
}

export function getThreadStatusMeta(status?: string, outcome?: string, smtpCode?: string | null) {
  const st = (status || "sent").toLowerCase();
  const out = (outcome || "").toUpperCase();

  if (st === "offer" || out === "OFFER") {
    return {
      label: "Offer",
      cls: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30",
      isSuccess: true,
      isFailed: false,
    };
  }
  if (st === "interview" || out === "INTERVIEW_INVITE") {
    return {
      label: "Interview",
      cls: "bg-blue-500/15 text-blue-300 border-blue-500/30",
      isSuccess: true,
      isFailed: false,
    };
  }
  if (st === "replied" || out === "POSITIVE_REPLY" || out === "QUESTION") {
    return {
      label: out === "QUESTION" ? "Question" : "Replied",
      cls: "bg-cyan-500/15 text-cyan-300 border-cyan-500/30",
      isSuccess: true,
      isFailed: false,
    };
  }
  if (st === "ooo" || out === "AUTO_REPLY") {
    return {
      label: "Auto-Reply / OOO",
      cls: "bg-slate-500/15 text-slate-300 border-slate-500/30",
      isSuccess: false,
      isFailed: false,
    };
  }
  if (st === "rejected" || out === "REJECTION") {
    return {
      label: "Rejected",
      cls: "bg-rose-500/10 text-rose-300 border-rose-500/25",
      isSuccess: false,
      isFailed: false,
    };
  }
  if (st === "bounced" || out.startsWith("BOUNCE_")) {
    const sub =
      out === "BOUNCE_POLICY"
        ? "Policy Blocked"
        : out === "BOUNCE_SENDER_BLOCKED"
        ? "Spam Blocked"
        : out === "BOUNCE_TEMP"
        ? "Temp Deferred"
        : "Bounced";
    return {
      label: smtpCode ? `${sub} (${smtpCode})` : sub,
      cls: "bg-rose-500/15 text-rose-300 border-rose-500/30",
      isSuccess: false,
      isFailed: true,
    };
  }
  if (st === "silent_failed" || out === "NO_REPLY_SILENT") {
    return {
      label: "Silent Fail (No Reply)",
      cls: "bg-amber-500/15 text-amber-300 border-amber-500/30",
      isSuccess: false,
      isFailed: true,
    };
  }
  return {
    label: "Awaiting Reply",
    cls: "bg-white/[0.04] text-slate-400 border-white/[0.08]",
    isSuccess: false,
    isFailed: false,
  };
}

export default function EmailThreadBadge({
  thread,
  status,
  score,
  outcome,
  smtpCode,
  compact = false,
}: EmailThreadBadgeProps) {
  const st = thread?.status ?? status;
  const out = thread?.aiAnalysis?.outcome ?? outcome;
  const sc = thread?.aiAnalysis?.score ?? score;
  const code = thread?.delivery?.smtpCode ?? smtpCode;
  const meta = getThreadStatusMeta(st, out, code);

  return (
    <span className="inline-flex items-center gap-1.5 flex-wrap">
      <span className={`text-[10px] font-mono font-medium px-2 py-0.5 rounded-md border ${meta.cls}`}>
        {meta.label}
      </span>
      {typeof sc === "number" && (
        <span
          className={`text-[10px] font-mono font-semibold px-1.5 py-0.5 rounded border ${
            sc >= 70
              ? "bg-emerald-500/10 text-emerald-300 border-emerald-500/25"
              : sc >= 40
              ? "bg-amber-500/10 text-amber-300 border-amber-500/25"
              : "bg-rose-500/10 text-rose-300 border-rose-500/25"
          }`}
          title="AI Thread Effectiveness Score (0-100)"
        >
          {compact ? `${sc}/100` : `AI Score: ${sc}/100`}
        </span>
      )}
    </span>
  );
}
