"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { useAppSelector } from "@/lib/store/hooks";
import { useTrackTelemetryEventsMutation } from "@/lib/store/api/analyticsApi";

export default function BehaviorTracker() {
  const pathname = usePathname();
  const { isAuthenticated } = useAppSelector((state) => state.auth);
  const [trackTelemetryEvents] = useTrackTelemetryEventsMutation();
  const lastPathRef = useRef<string | null>(null);
  const enteredAtRef = useRef<number | null>(null);

  useEffect(() => {
    if (!isAuthenticated || !pathname || pathname.startsWith("/admin")) return;

    const now = Date.now();
    const prevPath = lastPathRef.current;
    const dwell = prevPath && enteredAtRef.current !== null ? now - enteredAtRef.current : undefined;

    lastPathRef.current = pathname;
    enteredAtRef.current = now;

    trackTelemetryEvents({
      events: [
        ...(prevPath && dwell && dwell > 300
          ? [{ event: "page_dwell", route: prevPath, durationMs: dwell }]
          : []),
        { event: "page_view", route: pathname },
      ],
    })
      .unwrap()
      .catch(() => { });
  }, [pathname, isAuthenticated, trackTelemetryEvents]);

  return null;
}
