"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { useAppSelector } from "@/lib/store/hooks";

export default function BehaviorTracker() {
  const pathname = usePathname();
  const { isAuthenticated } = useAppSelector((state) => state.auth);
  const lastPathRef = useRef<string | null>(null);
  const enteredAtRef = useRef<number>(Date.now());

  useEffect(() => {
    if (!isAuthenticated || !pathname || pathname.startsWith("/admin")) return;

    const now = Date.now();
    const prevPath = lastPathRef.current;
    const dwell = prevPath ? now - enteredAtRef.current : undefined;

    lastPathRef.current = pathname;
    enteredAtRef.current = now;

    const payload = JSON.stringify({
      events: [
        ...(prevPath && dwell && dwell > 300
          ? [{ event: "page_dwell", route: prevPath, durationMs: dwell }]
          : []),
        { event: "page_view", route: pathname },
      ],
    });

    fetch("/api/telemetry/event", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: payload,
      keepalive: true,
    }).catch(() => {});
  }, [pathname, isAuthenticated]);

  return null;
}
