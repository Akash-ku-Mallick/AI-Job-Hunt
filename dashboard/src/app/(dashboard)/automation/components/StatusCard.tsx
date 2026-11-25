"use client";

import { Activity, Clock, Mail, Pause, Play, Power, RefreshCw, Server, Square, Terminal } from "lucide-react";
import toast from "react-hot-toast";
import {
  AutomationStatusResponse,
  AutomationCommand,
  isRunActive,
  useSendAutomationCommandMutation,
  useStartAutomationWorkerMutation,
  useStopAutomationWorkerMutation,
} from "@/lib/store/api/automationApi";
import { formatDateTime, formatRelative, getErrorMessage } from "./format";
import { useConfirm } from "@/components/ui/ConfirmModalProvider";

const RUN_STATUS_STYLES: Record<string, string> = {
  ok: "bg-emerald-500/10 text-emerald-300 border-emerald-500/30",
  error: "bg-rose-500/10 text-rose-300 border-rose-500/30",
  auth_required: "bg-amber-500/10 text-amber-300 border-amber-500/30",
  skipped: "bg-slate-700/40 text-slate-300 border-slate-600",
  cancelled: "bg-amber-500/10 text-amber-300 border-amber-500/30",
  abandoned: "bg-rose-500/10 text-rose-300 border-rose-500/30",
  failed: "bg-rose-500/10 text-rose-300 border-rose-500/30",
  running: "bg-indigo-500/10 text-indigo-300 border-indigo-500/30",
};

const PHASE_LABELS: Record<string, string> = {
  queued: "Queued",
  scraping: "Scraping job sites",
  processing: "Processing jobs",
};

export default function StatusCard({
  status,
  isFetching,
  onRefresh,
}: {
  status: AutomationStatusResponse | undefined;
  isFetching: boolean;
  onRefresh: () => void;
}) {
  const [sendCommand, { isLoading: isSending }] = useSendAutomationCommandMutation();
  const [startWorker, { isLoading: isStartingWorker }] = useStartAutomationWorkerMutation();
  const [stopWorker, { isLoading: isStoppingWorker }] = useStopAutomationWorkerMutation();
  const confirm = useConfirm();

  const settings = status?.settings;
  const lastRun = status?.lastRun;
  const summary = lastRun?.summary || settings?.lastRunSummary || null;
  const lastRunStatus = lastRun?.status || settings?.lastRunStatus || null;
  const lastRunAt = lastRun?.finishedAt || lastRun?.startedAt || settings?.lastRunAt || null;
  const cap = settings?.dailyEmailCap ?? 0;
  const sent = status?.todaySent ?? 0;
  const capPct = cap > 0 ? Math.min(100, Math.round((sent / cap) * 100)) : 0;

  const runActive = isRunActive(lastRun);

  const issue = async (command: AutomationCommand) => {
    try {
      const res = await sendCommand(command).unwrap();
      const offline = !status?.workerOnline;
      if (command === "run") {
        if (res.alreadyRunning) toast(res.message, { icon: "⏳" });
        else if (res.started) toast.success(res.message);
        else if (!res.queued) toast(res.message, { icon: "⏳" });
        else toast.success("Run requested. The worker starts it within about 10 seconds.");
      } else if (command === "pause") {
        toast.success(
          runActive
            ? "Paused. The current run stops after its current step."
            : offline
              ? "Paused. Scheduled runs and auto-send stay off, including after the worker starts."
              : "Paused. Scheduled runs and auto-send are off."
        );
      } else {
        toast.success(offline ? "Resumed. Scheduled runs continue once the worker is running." : "Resumed.");
      }
    } catch (err) {
      toast.error(getErrorMessage(err, "Failed to send command"));
    }
  };

  const launchWorker = async () => {
    try {
      const res = await startWorker().unwrap();
      toast.success(res.message);
    } catch (err) {
      toast.error(getErrorMessage(err, "Could not start the worker"));
    }
  };

  const haltWorker = async () => {
    const ok = await confirm({
      title: "Stop Automation Worker",
      description: "Stop the automation worker? A run in progress will be cancelled after its current step.",
      confirmText: "Stop Worker",
      cancelText: "Keep Running",
      variant: "danger",
    });
    if (!ok) return;
    try {
      const res = await stopWorker().unwrap();
      if (res.stopped) toast.success(res.message);
      else toast(res.message);
    } catch (err) {
      toast.error(getErrorMessage(err, "Could not stop the worker"));
    }
  };

  return (
    <section className="bg-slate-900/80 border border-slate-800/80 rounded-3xl p-5 sm:p-6 shadow-xl space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-center gap-3 flex-wrap">
          <div className="w-10 h-10 rounded-2xl bg-violet-500/10 border border-violet-500/20 text-violet-400 flex items-center justify-center">
            <Activity className="w-5 h-5" />
          </div>
          <h2 className="text-lg font-bold text-white tracking-tight">Worker status</h2>
          {status?.workerOnline ? (
            <span className="flex items-center gap-1.5 text-[11px] font-mono font-bold px-2.5 py-1 rounded-full bg-emerald-500/10 text-emerald-300 border border-emerald-500/30">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" /> Online
            </span>
          ) : (
            <span className="flex items-center gap-1.5 text-[11px] font-mono font-bold px-2.5 py-1 rounded-full bg-rose-500/10 text-rose-300 border border-rose-500/30">
              <span className="w-2 h-2 rounded-full bg-rose-400" /> Offline
            </span>
          )}
          {settings && (
            <span
              className={`text-[11px] font-mono font-bold px-2.5 py-1 rounded-full border ${
                !settings.enabled
                  ? "bg-slate-800 text-slate-400 border-slate-700"
                  : settings.paused
                    ? "bg-amber-500/10 text-amber-300 border-amber-500/30"
                    : "bg-indigo-500/10 text-indigo-300 border-indigo-500/30"
              }`}
            >
              {!settings.enabled ? "Disabled" : settings.paused ? "Paused" : "Enabled"}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => issue("run")}
            disabled={isSending}
            className="flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold bg-indigo-600 hover:bg-indigo-500 text-white disabled:opacity-50 transition-colors cursor-pointer"
          >
            <Play size={14} /> Run now
          </button>
          {settings?.paused ? (
            <button
              onClick={() => issue("resume")}
              disabled={isSending}
              className="flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold bg-emerald-600/20 text-emerald-300 border border-emerald-500/40 hover:bg-emerald-600/30 disabled:opacity-50 transition-colors cursor-pointer"
            >
              <Power size={14} /> Resume
            </button>
          ) : (
            <button
              onClick={() => issue("pause")}
              disabled={isSending}
              className="flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold bg-amber-600/20 text-amber-300 border border-amber-500/40 hover:bg-amber-600/30 disabled:opacity-50 transition-colors cursor-pointer"
            >
              <Pause size={14} /> Pause
            </button>
          )}
          {status?.workerOnline && (
            <button
              onClick={haltWorker}
              disabled={isStoppingWorker}
              title="Shut the worker process down (Pause only stops runs)"
              className="flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold bg-rose-600/20 text-rose-300 border border-rose-500/40 hover:bg-rose-600/30 disabled:opacity-50 transition-colors cursor-pointer"
            >
              <Square size={14} /> {isStoppingWorker ? "Stopping..." : "Stop worker"}
            </button>
          )}
          <button
            onClick={onRefresh}
            title="Refresh"
            className="p-2 rounded-xl bg-slate-800 border border-slate-700 text-slate-300 hover:text-white transition-colors cursor-pointer"
          >
            <RefreshCw size={14} className={isFetching ? "animate-spin" : ""} />
          </button>
        </div>
      </div>

      {(runActive || lastRun?.dryRun) && (
        <div className="flex flex-wrap items-center gap-2">
          {runActive && (
            <span className="flex items-center gap-1.5 text-[11px] font-mono font-bold px-2.5 py-1 rounded-full bg-indigo-500/10 text-indigo-300 border border-indigo-500/30">
              <span className="w-2 h-2 rounded-full bg-indigo-400 animate-pulse" /> Running
              {lastRun?.phase && PHASE_LABELS[lastRun.phase] ? ` · ${PHASE_LABELS[lastRun.phase]}` : ""}
            </span>
          )}
          {runActive && lastRun?.phaseDetail && (
            <span className="text-xs text-slate-400 break-words min-w-0">{lastRun.phaseDetail}</span>
          )}
          {lastRun?.dryRun && (
            <span className="text-[11px] font-mono font-bold px-2.5 py-1 rounded-full bg-amber-500/10 text-amber-300 border border-amber-500/30">
              Preview run - nothing was sent
            </span>
          )}
        </div>
      )}

      {status && !status.workerOnline && (
        <div className="rounded-2xl border border-slate-800 bg-slate-950/70 px-4 py-3 text-sm text-slate-300">
          <p className="flex items-center gap-2 font-semibold text-slate-200">
            <Terminal size={15} className="text-slate-400" /> The worker is not running on the automation PC.
          </p>
          <p className="mt-1 text-xs text-slate-400">
            Start it from the repository root with{" "}
            <code className="font-mono text-cyan-300 bg-slate-900 px-1.5 py-0.5 rounded border border-slate-800">
              scripts\start_automation_worker.bat
            </code>
            {status.heartbeatAt && <> · last heartbeat {formatRelative(status.heartbeatAt)}</>}
          </p>
          <button
            onClick={launchWorker}
            disabled={isStartingWorker}
            className="mt-3 flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold bg-slate-800 border border-slate-700 text-slate-100 hover:bg-slate-700 disabled:opacity-50 transition-colors cursor-pointer"
          >
            <Server size={14} /> Start worker
          </button>
          <p className="mt-1.5 text-[11px] text-slate-500">
            Run now also works without the worker: it starts a one-off run on this PC.
          </p>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-2xl bg-slate-950/60 border border-slate-800 p-4">
          <p className="text-[11px] uppercase tracking-wider text-slate-500 font-bold">Last run</p>
          <p className="mt-1 text-sm font-semibold text-slate-100">{formatDateTime(lastRunAt)}</p>
          <div className="mt-1.5 flex items-center gap-2 flex-wrap">
            {lastRunStatus && (
              <span
                className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded-full border ${
                  RUN_STATUS_STYLES[lastRunStatus] || RUN_STATUS_STYLES.skipped
                }`}
              >
                {lastRunStatus.replace("_", " ")}
              </span>
            )}
            {lastRun?.trigger && <span className="text-[10px] text-slate-500 font-mono">{lastRun.trigger}</span>}
          </div>
        </div>

        <div className="rounded-2xl bg-slate-950/60 border border-slate-800 p-4">
          <p className="text-[11px] uppercase tracking-wider text-slate-500 font-bold">Last run summary</p>
          {summary ? (
            <div className="mt-1 grid grid-cols-2 gap-x-3 gap-y-0.5 text-xs text-slate-300">
              <span>Scraped: <b className="text-slate-100">{summary.scraped ?? 0}</b></span>
              <span>Qualified: <b className="text-slate-100">{summary.qualified ?? 0}</b></span>
              <span>Auto-sent: <b className="text-emerald-300">{summary.autoSent ?? 0}</b></span>
              <span>Queued: <b className="text-amber-300">{summary.queued ?? 0}</b></span>
              {lastRun?.phaseDetail && ["cancelled", "abandoned", "failed"].includes(lastRunStatus || "") && (
                <span className="col-span-2 text-amber-300 break-words">{lastRun.phaseDetail}</span>
              )}
              {summary.errors && summary.errors.length > 0 && (
                <span className="col-span-2 text-rose-300 truncate" title={summary.errors.join("\n")}>
                  {summary.errors.length} error{summary.errors.length > 1 ? "s" : ""}: {summary.errors[0]}
                </span>
              )}
            </div>
          ) : (
            <p className="mt-1 text-sm text-slate-500">No runs yet</p>
          )}
        </div>

        <div className="rounded-2xl bg-slate-950/60 border border-slate-800 p-4">
          <p className="text-[11px] uppercase tracking-wider text-slate-500 font-bold flex items-center gap-1">
            <Clock size={12} /> Next run
          </p>
          <p className="mt-1 text-sm font-semibold text-slate-100">
            {settings?.enabled && !settings.paused ? formatDateTime(settings.nextRunAt) : "—"}
          </p>
          <p className="mt-0.5 text-xs text-slate-500">
            {settings?.enabled && !settings.paused
              ? settings.nextRunAt
                ? formatRelative(settings.nextRunAt)
                : "as soon as the worker picks it up"
              : settings?.paused
                ? "paused"
                : "automation disabled"}
          </p>
        </div>

        <div className="rounded-2xl bg-slate-950/60 border border-slate-800 p-4">
          <p className="text-[11px] uppercase tracking-wider text-slate-500 font-bold flex items-center gap-1">
            <Mail size={12} /> Sent today
          </p>
          <p className="mt-1 text-sm font-semibold text-slate-100">
            {sent} <span className="text-slate-500 font-normal">/ {cap}</span>
          </p>
          <div className="mt-2 h-1.5 rounded-full bg-slate-800 overflow-hidden">
            <div
              className={`h-full rounded-full ${capPct >= 100 ? "bg-rose-500" : "bg-emerald-500"}`}
              style={{ width: `${capPct}%` }}
            />
          </div>
          {status?.todaySentBreakdown && (
            <p className="mt-1 text-[10px] text-slate-500 font-mono">
              auto {status.todaySentBreakdown.auto} · approved {status.todaySentBreakdown.queue}
            </p>
          )}
        </div>
      </div>
    </section>
  );
}
