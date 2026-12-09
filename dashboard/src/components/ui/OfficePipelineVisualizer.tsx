"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { Copy, Check, Settings2, Users, X, Play, Square, Sparkles, Maximize2, Minimize2 } from "lucide-react";
import { buildPipelineTelemetryState } from "@/lib/pipeline/logParser";
import type { PipelineWorkerEvent } from "@/lib/pipeline/types";
import {
  useGetMailboxQuery,
  useGetOutreachWorkerStatusQuery,
  useGetProspectSourcesQuery,
} from "@/lib/store/api/campaignsApi";
import {
  OfficeSimulation,
  buildSimulatedE2EFlow,
  type OfficeWorkerSnapshot,
  type PlaybackProgressSnapshot,
} from "@/lib/office/officeEngine";
import { BACKING_HEIGHT, BACKING_WIDTH, CANVAS_HEIGHT, CANVAS_WIDTH } from "@/lib/office/pixelSprites";
import type { PipelineVisualizerConfig } from "@/types/configs";

interface OfficePipelineVisualizerProps {
  status: string;
  logs: string;
  events?: PipelineWorkerEvent[];
  sources: string[];
  authRequired?: string[];
  autoApply: boolean;
  config: PipelineVisualizerConfig;
  copiedLogs: boolean;
  onCopyLogs: () => void;
  compact?: boolean;
}

const STAGE_BADGES: Record<string, { label: string; dot: string }> = {
  idle: { label: "Standby Lounge", dot: "bg-slate-400" },
  init: { label: "Booting Crew", dot: "bg-sky-400 animate-pulse" },
  scraping: { label: "Collecting Sources", dot: "bg-blue-400 animate-pulse" },
  tier1: { label: "Tier 1 Filtering", dot: "bg-cyan-400 animate-pulse" },
  tier2: { label: "Tier 2 AI Scoring", dot: "bg-violet-400 animate-pulse" },
  sync: { label: "MongoDB Sync", dot: "bg-indigo-400 animate-pulse" },
  auto_apply: { label: "Outreach Dispatch", dot: "bg-amber-400 animate-pulse" },
  complete: { label: "Shift Complete", dot: "bg-emerald-400" },
  paused: { label: "Breakroom (Paused)", dot: "bg-amber-400" },
  failed: { label: "Alert / Failed", dot: "bg-rose-400" },
};

export default function OfficePipelineVisualizer({
  status,
  logs,
  events,
  sources,
  authRequired,
  autoApply,
  config,
  copiedLogs,
  onCopyLogs,
  compact = false,
}: OfficePipelineVisualizerProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const simRef = useRef<OfficeSimulation | null>(null);
  const [selectedWorker, setSelectedWorker] = useState<OfficeWorkerSnapshot | null>(null);
  const [hoveredName, setHoveredName] = useState<string | null>(null);
  const [playback, setPlayback] = useState<PlaybackProgressSnapshot | null>(null);
  const [expanded, setExpanded] = useState(false);

  const { data: outreachWorker } = useGetOutreachWorkerStatusQuery(undefined, {
    pollingInterval: 15_000,
    skipPollingIfUnfocused: true,
  });
  const { data: mailboxData } = useGetMailboxQuery(undefined, {
    pollingInterval: 15_000,
    skipPollingIfUnfocused: true,
    skip: !outreachWorker?.schedulerOnline,
  });
  const { data: prospectSourcesData } = useGetProspectSourcesQuery(undefined, {
    pollingInterval: status === "Running" ? 0 : 3_000,
    skipPollingIfUnfocused: true,
    skip: status === "Running",
  });

  const activeProspectRun = useMemo(
    () => prospectSourcesData?.runs?.find((r) => r.status === "running") || null,
    [prospectSourcesData?.runs]
  );
  const prospectRunning = Boolean(activeProspectRun) && status !== "Running" && !playback?.active;

  const effectiveStatus = prospectRunning ? "Running" : status;
  const effectiveLogs = prospectRunning ? (activeProspectRun?.logLines || []).join("\n") : logs;
  const effectiveEvents = prospectRunning
    ? (activeProspectRun?.events as PipelineWorkerEvent[] | undefined)
    : events;
  const effectiveSources = useMemo(
    () => (prospectRunning ? ["linkedin"] : sources),
    [prospectRunning, sources]
  );
  const effectiveAuthRequired = useMemo(
    () => (prospectRunning ? [] : authRequired),
    [prospectRunning, authRequired]
  );
  const effectiveAutoApply = prospectRunning
    ? Boolean(prospectSourcesData?.sources?.some((s) => Boolean(s.autoEnrollCampaignId)))
    : autoApply;

  const getSim = () => {
    if (!simRef.current) {
      simRef.current = new OfficeSimulation();
    }
    return simRef.current;
  };

  const telemetry = useMemo(
    () =>
      buildPipelineTelemetryState({
        status: effectiveStatus,
        logs: effectiveLogs,
        events: effectiveEvents,
        sources: effectiveSources,
        authRequired: effectiveAuthRequired,
        autoApply: effectiveAutoApply,
      }),
    [effectiveStatus, effectiveLogs, effectiveEvents, effectiveSources, effectiveAuthRequired, effectiveAutoApply]
  );

  useEffect(() => {
    const sim = getSim();
    sim.setOptions({
      showSpeechBubbles: config.showSpeechBubbles,
      animationSpeed: config.animationSpeed,
    });
    sim.setPlaybackCallback((snap) => {
      setPlayback(snap.active ? snap : null);
    });
  }, [config.showSpeechBubbles, config.animationSpeed]);

  useEffect(() => {
    const sim = getSim();
    sim.syncRosterAndTelemetry(telemetry, effectiveStatus);
    const updatedSelected = sim.getSelectedSnapshot();
    if (updatedSelected) {
      setSelectedWorker(updatedSelected);
    }
  }, [telemetry, effectiveStatus]);

  useEffect(() => {
    const sim = getSim();
    const mbox = mailboxData?.mailbox;
    sim.syncCampaignScheduler(
      Boolean(outreachWorker?.schedulerOnline),
      mbox?.sentToday,
      mbox?.limits?.dailyCap
    );
    const updatedSelected = sim.getSelectedSnapshot();
    if (updatedSelected) {
      setSelectedWorker(updatedSelected);
    }
  }, [outreachWorker?.schedulerOnline, mailboxData?.mailbox]);

  useEffect(() => {
    let rafId = 0;
    let lastRender = 0;
    const sim = getSim();

    const frame = (now: number) => {
      rafId = requestAnimationFrame(frame);
      if (typeof document !== "undefined" && document.hidden) return;

      const intervalMs = sim.getRecommendedFrameIntervalMs();
      if (lastRender !== 0 && intervalMs > 0 && now - lastRender < intervalMs) {
        return;
      }

      const dt = lastRender === 0 ? 0.016 : Math.min(0.5, (now - lastRender) / 1000);
      lastRender = now;

      const canvas = canvasRef.current;
      if (canvas) {
        const ctx = canvas.getContext("2d");
        if (ctx) {
          sim.update(dt);
          sim.render(ctx);
        }
      }
    };

    rafId = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(rafId);
  }, []);

  const handleReplay = () => {
    const sim = getSim();
    if (playback?.active && playback.mode === "replay") {
      sim.stopPlayback();
      return;
    }
    if (telemetry.allEvents.length > 0) {
      sim.startPlayback("replay", telemetry.allEvents, sources, telemetry.autoApplyEnabled);
    }
  };

  const handleSimulateE2E = () => {
    const sim = getSim();
    if (playback?.active && playback.mode === "simulate") {
      sim.stopPlayback();
      return;
    }
    const simEvents = buildSimulatedE2EFlow(sources, true);
    sim.startPlayback("simulate", simEvents, sources, true);
  };

  const toCanvasCoords = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    return {
      x: ((clientX - rect.left) / rect.width) * CANVAS_WIDTH,
      y: ((clientY - rect.top) / rect.height) * CANVAS_HEIGHT,
    };
  };

  const handleCanvasMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const coords = toCanvasCoords(e.clientX, e.clientY);
    if (!coords || !simRef.current) return;
    const hit = simRef.current.getWorkerAt(coords.x, coords.y);
    simRef.current.setHoveredWorker(hit?.id ?? null);
    setHoveredName(hit ? hit.label : null);
  };

  const handleCanvasClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const coords = toCanvasCoords(e.clientX, e.clientY);
    if (!coords || !simRef.current) return;
    const hit = simRef.current.getWorkerAt(coords.x, coords.y);
    simRef.current.setSelectedWorker(hit?.id ?? null);
    setSelectedWorker(hit);
  };

  const schedulerWorking = Boolean(outreachWorker?.schedulerOnline) && effectiveStatus !== "Running" && !playback?.active;
  const displayStage = playback?.active
    ? playback.stage
    : schedulerWorking
      ? "auto_apply"
      : telemetry.stage;
  const displayCounts = playback?.active ? playback.counts : telemetry.counts;
  const displayTicker = playback?.active
    ? playback.tickerLine
    : prospectRunning && activeProspectRun
      ? `LinkedIn SmartList (${activeProspectRun.sourceName || "Prospects"}): ${telemetry.latestLine}`
      : schedulerWorking && mailboxData?.mailbox
        ? `Campaign scheduler active — ${mailboxData.mailbox.sentToday}/${mailboxData.mailbox.limits.dailyCap} sent today from ${mailboxData.mailbox.email}`
        : telemetry.latestLine;
  const showSent = playback?.active
    ? playback.mode === "simulate" || telemetry.autoApplyEnabled
    : telemetry.autoApplyEnabled || schedulerWorking;
  const stageInfo = STAGE_BADGES[displayStage] || STAGE_BADGES.idle;

  return (
    <div className="rounded-lg border border-white/[0.08] bg-[#161922] overflow-hidden relative select-none">
      {/* Top HUD Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 bg-black/50 border-b border-white/[0.06] text-[11px] font-mono">
        <div className="flex items-center gap-2 min-w-0">
          <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-white/[0.06] border border-white/[0.08] text-slate-200">
            <span className={`w-1.5 h-1.5 rounded-full ${stageInfo.dot}`} />
            {stageInfo.label}
          </span>
          <span className="hidden sm:inline-flex items-center gap-1 text-slate-400">
            <Users className="w-3 h-3 text-slate-500" />
            Click a bot to inspect
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <span className="px-1.5 py-0.5 rounded bg-sky-500/10 text-sky-300 border border-sky-500/20">
            Raw: {displayCounts.rawScraped}
          </span>
          <span className="px-1.5 py-0.5 rounded bg-cyan-500/10 text-cyan-300 border border-cyan-500/20">
            T1: {displayCounts.tier1Passed}
          </span>
          <span className="px-1.5 py-0.5 rounded bg-emerald-500/10 text-emerald-300 border border-emerald-500/20">
            Qualified: {displayCounts.qualified}
          </span>
          <span className="px-1.5 py-0.5 rounded bg-indigo-500/10 text-indigo-300 border border-indigo-500/20">
            Saved: {displayCounts.inserted}
          </span>
          {showSent && (
            <span className="px-1.5 py-0.5 rounded bg-amber-500/10 text-amber-300 border border-amber-500/20">
              Sent: {schedulerWorking && mailboxData?.mailbox ? mailboxData.mailbox.sentToday : displayCounts.emailsSent}
            </span>
          )}

          {effectiveStatus !== "Running" && (
            <button
              type="button"
              onClick={handleSimulateE2E}
              className={`ml-1 inline-flex items-center gap-1 px-2 py-0.5 rounded border transition-colors cursor-pointer ${
                playback?.active && playback.mode === "simulate"
                  ? "bg-violet-500/25 text-violet-200 border-violet-400/50"
                  : "bg-violet-500/15 hover:bg-violet-500/25 text-violet-300 border-violet-400/30"
              }`}
              title="Simulate complete end-to-end pipeline flow across all office stations"
            >
              {playback?.active && playback.mode === "simulate" ? (
                <>
                  <Square className="w-2.5 h-2.5 fill-current" />
                  <span>Sim {playback.index}/{playback.total}</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-3 h-3" />
                  <span>Simulate E2E</span>
                </>
              )}
            </button>
          )}

          {effectiveStatus !== "Running" && telemetry.allEvents.length > 0 && (
            <button
              type="button"
              onClick={handleReplay}
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border transition-colors cursor-pointer ${
                playback?.active && playback.mode === "replay"
                  ? "bg-amber-500/20 text-amber-300 border-amber-400/40"
                  : "bg-sky-500/15 hover:bg-sky-500/25 text-sky-300 border-sky-400/30"
              }`}
              title={playback?.active && playback.mode === "replay" ? "Stop replay" : "Replay recorded run"}
            >
              {playback?.active && playback.mode === "replay" ? (
                <>
                  <Square className="w-2.5 h-2.5 fill-current" />
                  <span>Replay {playback.index}/{playback.total}</span>
                </>
              ) : (
                <>
                  <Play className="w-2.5 h-2.5 fill-current" />
                  <span>Replay ({telemetry.allEvents.length})</span>
                </>
              )}
            </button>
          )}

          {logs && (
            <button
              type="button"
              onClick={onCopyLogs}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-white/[0.05] hover:bg-white/[0.1] text-slate-300 border border-white/[0.08] transition-colors cursor-pointer"
              title="Copy full terminal logs"
            >
              {copiedLogs ? (
                <>
                  <Check className="w-3 h-3 text-emerald-400" />
                  <span className="text-emerald-400">Copied</span>
                </>
              ) : (
                <>
                  <Copy className="w-3 h-3 text-slate-400" />
                  <span className="hidden md:inline">Copy logs</span>
                </>
              )}
            </button>
          )}
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-white/[0.04] hover:bg-white/[0.09] text-slate-400 hover:text-slate-200 border border-white/[0.08] transition-colors cursor-pointer"
            title={expanded ? "Restore default size" : "Expand 2D campus view"}
          >
            {expanded ? <Minimize2 className="w-3 h-3" /> : <Maximize2 className="w-3 h-3" />}
          </button>
          <Link
            href="/configs"
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-white/[0.04] hover:bg-white/[0.09] text-slate-400 hover:text-slate-200 border border-white/[0.08] transition-colors"
            title="Configure 2D Office settings"
          >
            <Settings2 className="w-3 h-3" />
          </Link>
        </div>
      </div>

      {/* 2D Pixel Campus Canvas Viewport */}
      <div
        className={`relative w-full bg-[#6ab841] flex items-center justify-center transition-all ${
          expanded
            ? "aspect-[44/24] max-h-[680px]"
            : compact
              ? "aspect-[44/24] max-h-[300px]"
              : "aspect-[44/24] max-h-[520px]"
        }`}
      >
        <canvas
          ref={canvasRef}
          width={BACKING_WIDTH}
          height={BACKING_HEIGHT}
          onMouseMove={handleCanvasMove}
          onMouseLeave={() => {
            simRef.current?.setHoveredWorker(null);
            setHoveredName(null);
          }}
          onClick={handleCanvasClick}
          className={`w-full h-full object-contain ${hoveredName ? "cursor-pointer" : "cursor-default"}`}
        />

        {/* Smallville-style Live Activity Callout Card */}
        {(playback?.active || effectiveStatus === "Running" || schedulerWorking) && displayTicker && (
          <div className="pointer-events-none absolute top-2.5 right-2.5 max-w-[260px] rounded-lg bg-white/95 border-2 border-slate-800 px-2.5 py-1.5 shadow-lg text-[11px] font-mono text-slate-900 leading-snug">
            <span className="font-bold text-sky-700">{stageInfo.label}: </span>
            <span>{displayTicker}</span>
          </div>
        )}

        {/* Campus Legend Pills */}
        <div className="pointer-events-none absolute bottom-2 left-3 flex flex-wrap items-center gap-1.5 text-[10px] font-mono text-white/90">
          <span className="px-1.5 py-0.5 rounded bg-slate-950/75 border border-white/15">Portals Plaza</span>
          <span className="px-1.5 py-0.5 rounded bg-slate-950/75 border border-white/15 hidden sm:inline">Filter & AI Lab</span>
          <span className="px-1.5 py-0.5 rounded bg-slate-950/75 border border-white/15 hidden md:inline">429 Cafe</span>
          <span className="px-1.5 py-0.5 rounded bg-slate-950/75 border border-white/15 hidden md:inline">DB Vault & Outbox</span>
        </div>

        {/* Selected Worker Inspector Card */}
        {selectedWorker && (
          <div className="absolute top-2.5 left-2.5 z-10 w-64 rounded-lg bg-slate-950/90 border border-white/15 p-3 shadow-xl backdrop-blur-md text-xs">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="font-semibold text-white">{selectedWorker.label}</p>
                <p className="text-[11px] font-mono text-slate-400">{selectedWorker.role}</p>
              </div>
              <button
                type="button"
                onClick={() => {
                  simRef.current?.setSelectedWorker(null);
                  setSelectedWorker(null);
                }}
                className="text-slate-400 hover:text-white p-0.5 cursor-pointer"
                aria-label="Close worker inspector"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="mt-2 pt-2 border-t border-white/10 space-y-1 text-[11px]">
              <div className="flex items-center justify-between">
                <span className="text-slate-500 font-mono">State</span>
                <span className="px-1.5 py-0.5 rounded bg-white/[0.06] text-slate-200 font-mono uppercase text-[10px]">
                  {selectedWorker.state.replace("_", " ")}
                </span>
              </div>
              <p className="text-slate-300 leading-snug break-words">
                {selectedWorker.currentTask || "Standing by in office lounge."}
              </p>
            </div>
          </div>
        )}
      </div>

      {/* Optional Live Log Ticker */}
      {config.showLogTicker && (
        <div className="px-3 py-1.5 bg-black/70 border-t border-white/[0.06] flex items-center gap-2 text-[11px] font-mono">
          <span className="text-emerald-400 shrink-0">&gt;_</span>
          <span className="text-slate-300 truncate">
            {displayTicker || "Idle — click Simulate E2E or Start scraper to watch bots work."}
          </span>
        </div>
      )}
    </div>
  );
}
