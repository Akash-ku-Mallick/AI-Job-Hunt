"use client";

import { LogIn } from "lucide-react";

interface AuthRequiredBannerProps {
  providers?: string[] | null;
  message?: string | null;
  className?: string;
}

/**
 * Warns that a scraper source is logged out on the automation PC.
 * Renders nothing unless LinkedIn (or another provider) needs a manual re-login.
 */
export default function AuthRequiredBanner({ providers, message, className = "" }: AuthRequiredBannerProps) {
  const list = (providers || []).map((p) => p.toLowerCase());
  if (list.length === 0) return null;

  const hasLinkedIn = list.includes("linkedin");
  const others = list.filter((p) => p !== "linkedin");

  return (
    <div
      role="alert"
      className={`flex items-start gap-3 rounded-2xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-amber-200 ${className}`}
    >
      <LogIn className="w-5 h-5 shrink-0 mt-0.5 text-amber-400" />
      <div className="text-sm leading-relaxed min-w-0">
        {hasLinkedIn && (
          <p className="font-semibold">
            LinkedIn is logged out on the automation PC — log in in the browser-act profile, then press Run now.
          </p>
        )}
        {others.length > 0 && (
          <p className={hasLinkedIn ? "mt-1 text-amber-200/80" : "font-semibold"}>
            Login required for: {others.map((p) => p.charAt(0).toUpperCase() + p.slice(1)).join(", ")}.
          </p>
        )}
        {message && <p className="mt-1 text-xs text-amber-200/70 break-words">{message}</p>}
      </div>
    </div>
  );
}
