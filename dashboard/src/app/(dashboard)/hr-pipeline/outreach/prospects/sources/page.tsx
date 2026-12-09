"use client";

import { Fragment, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowLeft,
  Building2,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  ExternalLink,
  Loader2,
  MessageSquareText,
  Pause,
  Pencil,
  Play,
  Plus,
  Radar,
  RefreshCw,
  Search,
  Trash2,
} from "lucide-react";
import toast from "react-hot-toast";
import { useConfirm } from "@/components/ui/ConfirmModalProvider";
import {
  ProspectSource,
  SourceType,
  useDeleteProspectSourceMutation,
  useGetCampaignsQuery,
  useGetProspectSourcesQuery,
  useRunProspectSourceMutation,
  useUpdateProspectSourceMutation,
} from "@/lib/store/api/campaignsApi";
import ImportLinkedInDrawer from "../../components/ImportLinkedInDrawer";
import { Empty, formatRelative, getErrorMessage } from "../../components/ui";

const SOURCE_META: Record<SourceType, { label: string; icon: typeof Search }> = {
  people_search: { label: "People search", icon: Search },
  post_engagers: { label: "Post engagers", icon: MessageSquareText },
  hiring_companies: { label: "Hiring companies", icon: Building2 },
};

export default function ProspectSourcesPage() {
  const [checkSession, setCheckSession] = useState(true);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editingSource, setEditingSource] = useState<ProspectSource | null>(null);
  const [expandedRunId, setExpandedRunId] = useState<string | null>(null);

  const confirm = useConfirm();

  const { data, isLoading, isFetching, refetch } = useGetProspectSourcesQuery({ checkSession });
  const { data: campData } = useGetCampaignsQuery();
  const [runSource, { isLoading: startingRun }] = useRunProspectSourceMutation();
  const [updateSource] = useUpdateProspectSourceMutation();
  const [deleteSource] = useDeleteProspectSourceMutation();

  const sources = data?.sources || [];
  const runs = data?.runs || [];
  const session = data?.sessionStatus;
  const campaignsById = new Map((campData?.campaigns || []).map((c) => [c._id, c.name]));

  const activeRun = runs.find((r) => r.status === "running") || null;
  const hasActiveRun = Boolean(activeRun);
  useEffect(() => {
    if (!hasActiveRun) return;
    const timer = setInterval(() => {
      void refetch();
    }, 2000);
    return () => clearInterval(timer);
  }, [hasActiveRun, refetch]);

  const handleRunNow = async (id: string) => {
    try {
      const res = await runSource(id).unwrap();
      if (res.alreadyRunning) {
        toast(
          res.busySourceName
            ? `LinkedIn session is busy running "${res.busySourceName}"`
            : "Scraper is already running"
        );
      } else {
        toast.success("Scraper launched in background — visible in the main 2D Office window");
      }
      void refetch();
    } catch (err) {
      toast.error(getErrorMessage(err, "Failed to launch scraper"));
    }
  };

  const handleToggleStatus = async (id: string, current: "active" | "paused") => {
    const next = current === "active" ? "paused" : "active";
    try {
      await updateSource({ id, status: next }).unwrap();
      toast.success(next === "active" ? "Source activated" : "Source paused");
    } catch (err) {
      toast.error(getErrorMessage(err, "Failed to update source"));
    }
  };

  const handleDelete = async (id: string, name: string) => {
    const ok = await confirm({
      title: "Delete LinkedIn SmartList source",
      description: `Remove "${name}"? Already-scraped prospects remain in your Prospects list.`,
      confirmText: "Delete source",
      variant: "danger",
    });
    if (!ok) return;
    try {
      await deleteSource(id).unwrap();
      toast.success("Source removed");
    } catch (err) {
      toast.error(getErrorMessage(err, "Failed to delete source"));
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Link
            href="/hr-pipeline/outreach/prospects"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#121622] hover:bg-[#1a1f2e] border border-white/[0.08] text-xs font-medium text-[#a3a9b8] hover:text-[#eef0f5] transition-colors"
          >
            <ArrowLeft size={13} />
            <span>Back to prospects</span>
          </Link>
          <div>
            <h2 className="text-sm font-medium text-[#eef0f5] tracking-tight">
              LinkedIn signal sources &amp; SmartLists
            </h2>
            <p className="text-xs text-[#7a8296]">
              Intent capture pipelines with anti-ban volume caps, email verification, and live 2D telemetry.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setDrawerOpen(true)}
            className="px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <Plus size={13} />
            <span>New signal source</span>
          </button>
        </div>
      </div>

      {/* Session Health Banner */}
      <div className="bg-[#121622] border border-white/[0.08] rounded-2xl p-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 text-xs">
          {session?.sessionActive ? (
            <>
              <CheckCircle2 size={16} className="text-emerald-400 shrink-0" />
              <div>
                <span className="font-medium text-emerald-300">LinkedIn browser-act ready</span>
                <span className="text-[#7a8296] ml-2 font-mono">({session.sessionId})</span>
              </div>
            </>
          ) : (
            <>
              <AlertTriangle size={16} className="text-amber-400 shrink-0" />
              <div>
                <span className="font-medium text-amber-300">
                  {session?.browserActInstalled === false
                    ? "browser-act CLI not found"
                    : "No LinkedIn browser profile detected"}
                </span>
                <p className="text-[#7a8296] mt-0.5">
                  Reuses <span className="font-mono text-[#a3a9b8]">browser-act --session linkedin-session</span>. Ensure LinkedIn is logged in inside Chrome.
                </p>
              </div>
            </>
          )}
        </div>

        <button
          type="button"
          onClick={() => {
            setCheckSession(true);
            void refetch();
          }}
          disabled={isFetching}
          className="px-3 py-1.5 rounded-lg bg-[#1a1f2e] hover:bg-[#22283a] border border-white/[0.08] text-xs font-medium text-[#eef0f5] inline-flex items-center gap-1.5 transition-colors disabled:opacity-50 cursor-pointer"
        >
          <RefreshCw size={12} className={isFetching ? "animate-spin" : ""} />
          <span>Check session</span>
        </button>
      </div>

      {/* Sources List */}
      {isLoading ? (
        <div className="p-6 rounded-2xl bg-[#121622] border border-white/[0.08] text-xs font-mono text-[#7a8296] flex items-center gap-2">
          <Loader2 size={14} className="animate-spin text-blue-400" />
          <span>Loading SmartList sources</span>
        </div>
      ) : sources.length === 0 ? (
        <Empty>
          No LinkedIn signal sources configured yet. Click <strong>New signal source</strong> above to add a People Search URL, Post Engagers URL, or Hiring Companies rule.
        </Empty>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {sources.map((s) => {
            const meta = SOURCE_META[s.sourceType] || SOURCE_META.people_search;
            const Icon = meta.icon;
            const isRunningThis = activeRun?.sourceId === s._id;
            const autoCampName = s.autoEnrollCampaignId ? campaignsById.get(s.autoEnrollCampaignId) : null;

            return (
              <div
                key={s._id}
                className="bg-[#121622] border border-white/[0.08] rounded-2xl p-5 flex flex-col justify-between gap-4"
              >
                <div className="space-y-3">
                  <div className="flex items-start gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-lg bg-[#1a1f2e] border border-white/[0.08] text-blue-400 flex items-center justify-center shrink-0">
                      <Icon size={16} />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h3 className="text-sm font-medium text-[#eef0f5] truncate">{s.name}</h3>
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-medium border ${s.status === "active"
                            ? "bg-emerald-500/10 text-emerald-300 border-emerald-500/20"
                            : "bg-white/[0.04] text-[#7a8296] border-white/[0.08]"
                            }`}
                        >
                          {s.status}
                        </span>
                        <span className="px-2 py-0.5 rounded text-[10px] font-mono bg-[#0d1018] border border-white/[0.08] text-[#a3a9b8]">
                          {meta.label}
                        </span>
                      </div>

                      {s.url ? (
                        <a
                          href={s.url}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-[11px] font-mono text-blue-400 hover:underline mt-1 max-w-full truncate"
                        >
                          <span className="truncate max-w-[340px]">{s.url}</span>
                          <ExternalLink size={10} className="shrink-0" />
                        </a>
                      ) : (
                        <p className="text-[11px] text-[#7a8296] mt-1">
                          Targets HR &amp; Talent roles at companies with active listings in your Jobs table.
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Cumulative Stats */}
                  <div className="grid grid-cols-4 gap-2 p-3 rounded-xl bg-[#0d1018] border border-white/[0.06] text-center">
                    <div>
                      <p className="text-[11px] text-[#7a8296]">Scraped</p>
                      <p className="text-sm font-medium font-mono tabular-nums text-[#eef0f5]">
                        {s.stats?.totalScraped ?? 0}
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] text-[#7a8296]">Verified</p>
                      <p className="text-sm font-medium font-mono tabular-nums text-emerald-300">
                        {s.stats?.totalVerified ?? 0}
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] text-[#7a8296]">Hot leads</p>
                      <p className="text-sm font-medium font-mono tabular-nums text-rose-300">
                        {s.stats?.totalHot ?? 0}
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] text-[#7a8296]">Enrolled</p>
                      <p className="text-sm font-medium font-mono tabular-nums text-blue-300">
                        {s.stats?.totalEnrolled ?? 0}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#7a8296]">
                    <span className="font-mono tabular-nums">
                      Cap: {s.maxPagesPerRun}p · {s.maxProfilesPerRun}/run · {s.dailyProfileCap}/24h
                    </span>
                    {s.sourceType === "people_search" && (
                      <span className="px-2 py-0.5 rounded bg-[#0d1018] border border-white/[0.08] font-mono text-[#a3a9b8]">
                        Next: p.{s.nextPageCursor ?? 1}
                      </span>
                    )}
                    {s.scheduleInterval && s.scheduleInterval !== "manual" && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-blue-500/10 border border-blue-500/20 text-blue-300 capitalize">
                        <Clock size={10} />
                        <span>{s.scheduleInterval}</span>
                      </span>
                    )}
                    {autoCampName && (
                      <span className="px-2 py-0.5 rounded bg-emerald-500/10 border border-emerald-500/20 text-emerald-300">
                        Auto-enroll ({s.autoEnrollMinTemp}+): {autoCampName}
                      </span>
                    )}
                    {s.lastRunAt && <span className="ml-auto">Last run {formatRelative(s.lastRunAt)}</span>}
                  </div>

                  {s.lastError && (
                    <div className="p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/20 text-[11px] text-rose-300">
                      {s.lastError}
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-white/[0.06]">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void handleToggleStatus(s._id, s.status)}
                      disabled={isRunningThis}
                      className="px-3 py-1.5 rounded-lg bg-[#1a1f2e] hover:bg-[#22283a] border border-white/[0.08] text-xs font-medium text-[#a3a9b8] hover:text-[#eef0f5] inline-flex items-center gap-1.5 transition-colors disabled:opacity-50 cursor-pointer"
                    >
                      {s.status === "active" ? <Pause size={12} /> : <Play size={12} />}
                      <span>{s.status === "active" ? "Pause" : "Activate"}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingSource(s);
                        setDrawerOpen(true);
                      }}
                      disabled={isRunningThis}
                      className="p-2 rounded-lg bg-[#1a1f2e] hover:bg-[#22283a] border border-white/[0.08] text-[#a3a9b8] hover:text-[#eef0f5] transition-colors disabled:opacity-50 cursor-pointer"
                      aria-label="Edit source"
                      title="Edit source"
                    >
                      <Pencil size={12} />
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDelete(s._id, s.name)}
                      disabled={isRunningThis}
                      className="p-2 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/20 text-rose-400 transition-colors disabled:opacity-50 cursor-pointer"
                      aria-label="Delete source"
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => void handleRunNow(s._id)}
                    disabled={Boolean(activeRun) || startingRun || s.status === "paused"}
                    className="px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium inline-flex items-center gap-1.5 transition-colors disabled:opacity-50 cursor-pointer"
                  >
                    {isRunningThis ? <Loader2 size={12} className="animate-spin" /> : <Play size={12} />}
                    <span>
                      {isRunningThis
                        ? "Running in 2D view..."
                        : activeRun
                          ? "Session busy"
                          : "Run scraper"}
                    </span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Recent Runs History */}
      {runs.length > 0 && (
        <div className="bg-[#121622] border border-white/[0.08] rounded-2xl p-5 space-y-4">
          <div className="flex items-center gap-2.5">
            <Radar size={15} className="text-blue-400" />
            <h3 className="text-sm font-medium text-[#eef0f5]">Recent signal scraper runs</h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="text-[11px] font-medium text-[#7a8296] border-b border-white/[0.08]">
                <tr>
                  <th className="text-left py-2 pr-3 font-medium">Source</th>
                  <th className="text-left py-2 px-2 font-medium">Status</th>
                  <th className="text-right py-2 px-2 font-medium">Scraped</th>
                  <th className="text-right py-2 px-2 font-medium">Verified</th>
                  <th className="text-right py-2 px-2 font-medium">Hot</th>
                  <th className="text-right py-2 px-2 font-medium">Enrolled</th>
                  <th className="text-right py-2 px-2 font-medium">When</th>
                  <th className="text-right py-2 pl-2 font-medium">Logs</th>
                </tr>
              </thead>
              <tbody>
                {runs.map((r) => {
                  const isExpanded = expandedRunId === r._id;
                  const logs = r.logLines || [];
                  return (
                    <Fragment key={r._id}>
                      <tr
                        className="border-t border-white/[0.06] hover:bg-white/[0.02] cursor-pointer transition-colors"
                        onClick={() => setExpandedRunId(isExpanded ? null : r._id)}
                      >
                        <td className="py-2.5 pr-3 font-medium text-[#eef0f5]">{r.sourceName || r.sourceType}</td>
                        <td className="py-2.5 px-2">
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-medium border ${r.status === "completed"
                              ? "bg-emerald-500/10 text-emerald-300 border-emerald-500/20"
                              : r.status === "auth_required"
                                ? "bg-amber-500/10 text-amber-300 border-amber-500/20"
                                : r.status === "running"
                                  ? "bg-blue-500/10 text-blue-300 border-blue-500/20"
                                  : "bg-rose-500/10 text-rose-300 border-rose-500/20"
                              }`}
                          >
                            {r.status}
                          </span>
                          {(r.error || r.note) && (
                            <p className="text-[11px] text-[#7a8296] mt-0.5 max-w-xs truncate" title={r.error || r.note}>
                              {r.error || r.note}
                            </p>
                          )}
                        </td>
                        <td className="py-2.5 px-2 text-right font-mono tabular-nums text-[#eef0f5]">{r.scraped ?? 0}</td>
                        <td className="py-2.5 px-2 text-right font-mono tabular-nums text-emerald-300">
                          {r.emailsVerified ?? 0}
                        </td>
                        <td className="py-2.5 px-2 text-right font-mono tabular-nums text-rose-300">{r.hot ?? 0}</td>
                        <td className="py-2.5 px-2 text-right font-mono tabular-nums text-blue-300">{r.enrolled ?? 0}</td>
                        <td className="py-2.5 px-2 text-right text-[#7a8296]">{formatRelative(r.startedAt)}</td>
                        <td className="py-2.5 pl-2 text-right text-[#7a8296]">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setExpandedRunId(isExpanded ? null : r._id);
                            }}
                            aria-label={isExpanded ? "Hide run logs" : "View run logs"}
                            className="p-1 rounded hover:bg-white/[0.06] text-[#a3a9b8] inline-flex items-center gap-1"
                          >
                            <span className="font-mono text-[10px]">{logs.length}</span>
                            {isExpanded ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
                          </button>
                        </td>
                      </tr>
                      {isExpanded && (
                        <tr className="border-t border-white/[0.04] bg-[#0d1018]">
                          <td colSpan={8} className="p-3">
                            {logs.length > 0 ? (
                              <pre className="text-[11px] font-mono text-[#a3a9b8] whitespace-pre-wrap max-h-48 overflow-y-auto leading-relaxed">
                                {logs.join("\n")}
                              </pre>
                            ) : (
                              <p className="text-[11px] text-[#7a8296]">No detailed log lines recorded for this run.</p>
                            )}
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {drawerOpen && (
        <ImportLinkedInDrawer
          initialSource={editingSource}
          onClose={() => {
            setDrawerOpen(false);
            setEditingSource(null);
          }}
          onImported={(_listName, startedRun) => {
            if (startedRun) {
              void refetch();
            }
          }}
        />
      )}
    </div>
  );
}
