"use client";

import React, { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { 
  History, 
  Search, 
  RefreshCw, 
  Building2, 
  MapPin, 
  Mail, 
  Clock, 
  X, 
  Send, 
  ChevronRight, 
  FileText,
  Layers,
  ArrowRight
} from "lucide-react";
import { Job } from "../types";
import { useGetJdHistoryQuery } from "@/lib/store/api/jdAutomationApi";
import { Pagination } from "@/components/Pagination";
import EmailThreadBadge from "@/components/ui/EmailThreadBadge";
import EmailThreadActionModal from "@/components/ui/EmailThreadActionModal";
import { SerializedEmailThread } from "@/app/lib/emailThreads";
import toast from "react-hot-toast";

interface JdHistoryTabProps {
  onLoadJobForFollowUp?: (job: Job) => void;
}

export default function JdHistoryTab({ onLoadJobForFollowUp }: JdHistoryTabProps) {
  const router = useRouter();
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(12);
  const [searchTerm, setSearchTerm] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("ALL");
  const [syncingThreads, setSyncingThreads] = useState(false);
  const [activeModalThread, setActiveModalThread] = useState<{
    thread: SerializedEmailThread;
    mode: "reply" | "retry";
    description?: string;
  } | null>(null);

  // Debounce search query so typing sends queries without spamming
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchTerm);
      setCurrentPage(1);
    }, 350);
    return () => clearTimeout(timer);
  }, [searchTerm]);

  const { data: historyData, isFetching: loading, refetch } = useGetJdHistoryQuery({
    page: currentPage,
    pageSize,
    status: statusFilter,
    search: debouncedSearch,
  });

  const jobs: Job[] = historyData?.jobs || [];
  const totalItems = historyData?.total ?? 0;
  const totalPages = historyData?.totalPages ?? 1;
  const counts = historyData?.counts || {
    all: totalItems,
    autoApplied: 0,
    sent: 0,
    filtered: 0,
    pending: 0,
    failed: 0,
    replied: 0,
  };

  const handleSyncThreads = async () => {
    setSyncingThreads(true);
    try {
      const res = await fetch("/api/email/threads", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "sync" }),
      });
      const json = await res.json();
      if (res.ok && json.success) {
        toast.success(`Synced! ${json.processed ?? 0} reply(s), ${json.silentFailedMarked ?? 0} silent fail(s).`);
        refetch();
      } else {
        toast.error(json.error || "Sync failed");
      }
    } catch {
      toast.error("Failed to sync inbox threads");
    } finally {
      setSyncingThreads(false);
    }
  };

  const handleStatusChange = (status: string) => {
    setStatusFilter(status);
    setCurrentPage(1);
  };

  return (
    <div className="space-y-6">
      {/* Header & Controls Bar */}
      <div className="bg-[var(--surface)] border border-[var(--border-hairline)] rounded-xl p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="p-2 rounded-lg bg-white/[0.04] border border-white/[0.08] text-slate-300">
            <History size={18} />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-slate-100">Analyzed JD & outreach history</h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Review saved job descriptions, AI match reasoning, research excerpts, and sent outreach copy.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Search Input */}
          <div className="relative min-w-[220px]">
            <Search className="absolute left-3 top-2.5 w-3.5 h-3.5 text-slate-500" />
            <input
              type="text"
              placeholder="Search company, title, email..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full bg-black/30 border border-white/[0.08] focus:border-white/20 rounded-lg pl-8 pr-8 py-1.5 text-xs text-slate-100 placeholder-slate-500 outline-none transition-colors font-sans"
            />
            {searchTerm && (
              <button
                onClick={() => setSearchTerm("")}
                className="absolute right-2.5 top-2 text-slate-500 hover:text-slate-300 cursor-pointer"
                title="Clear search"
              >
                <X size={13} />
              </button>
            )}
          </div>

          {/* Filter Status Switcher */}
          <div className="flex items-center bg-black/30 rounded-lg p-0.5 border border-white/[0.06] text-xs overflow-x-auto">
            <button
              onClick={() => handleStatusChange("ALL")}
              className={`px-2.5 py-1 rounded-md font-medium transition-colors whitespace-nowrap flex items-center gap-1.5 cursor-pointer ${
                statusFilter === "ALL"
                  ? "bg-white/[0.08] text-white border border-white/[0.1]"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              <span>All</span>
              <span className="font-mono text-[10px] tabular-nums text-slate-400">({counts.all})</span>
            </button>
            <button
              onClick={() => handleStatusChange("AUTO-APPLIED")}
              className={`px-2.5 py-1 rounded-md font-medium transition-colors whitespace-nowrap flex items-center gap-1.5 cursor-pointer ${
                statusFilter === "AUTO-APPLIED"
                  ? "bg-white/[0.08] text-white border border-white/[0.1]"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              <span>Auto-applied</span>
              <span className="font-mono text-[10px] tabular-nums text-slate-400">({counts.autoApplied})</span>
            </button>
            <button
              onClick={() => handleStatusChange("SENT")}
              className={`px-2.5 py-1 rounded-md font-medium transition-colors whitespace-nowrap flex items-center gap-1.5 cursor-pointer ${
                statusFilter === "SENT"
                  ? "bg-white/[0.08] text-white border border-white/[0.1]"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              <span>Outreach sent</span>
              <span className="font-mono text-[10px] tabular-nums text-slate-400">({counts.sent})</span>
            </button>
            <button
              onClick={() => handleStatusChange("FILTERED")}
              className={`px-2.5 py-1 rounded-md font-medium transition-colors whitespace-nowrap flex items-center gap-1.5 cursor-pointer ${
                statusFilter === "FILTERED"
                  ? "bg-white/[0.08] text-white border border-white/[0.1]"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              <span>Filtered</span>
              <span className="font-mono text-[10px] tabular-nums text-slate-400">({counts.filtered})</span>
            </button>
            <button
              onClick={() => handleStatusChange("REPLIED")}
              className={`px-2.5 py-1 rounded-md font-medium transition-colors whitespace-nowrap flex items-center gap-1.5 cursor-pointer ${
                statusFilter === "REPLIED"
                  ? "bg-white/[0.08] text-white border border-white/[0.1]"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              <span>Replied</span>
              <span className="font-mono text-[10px] tabular-nums text-emerald-400">({counts.replied ?? 0})</span>
            </button>
            <button
              onClick={() => handleStatusChange("FAILED")}
              className={`px-2.5 py-1 rounded-md font-medium transition-colors whitespace-nowrap flex items-center gap-1.5 cursor-pointer ${
                statusFilter === "FAILED"
                  ? "bg-white/[0.08] text-white border border-white/[0.1]"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              <span>Failed / Silent</span>
              <span className="font-mono text-[10px] tabular-nums text-rose-400">({counts.failed ?? 0})</span>
            </button>
            <button
              onClick={() => handleStatusChange("PENDING")}
              className={`px-2.5 py-1 rounded-md font-medium transition-colors whitespace-nowrap flex items-center gap-1.5 cursor-pointer ${
                statusFilter === "PENDING"
                  ? "bg-white/[0.08] text-white border border-white/[0.1]"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              <span>Pending</span>
              <span className="font-mono text-[10px] tabular-nums text-slate-400">({counts.pending})</span>
            </button>
          </div>

          <button
            onClick={handleSyncThreads}
            disabled={syncingThreads}
            className="px-2.5 py-1.5 rounded-lg bg-blue-600/20 hover:bg-blue-600/30 border border-blue-500/30 text-blue-300 text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
            title="Sync privacy-scoped inbox replies and silent failures"
          >
            <RefreshCw size={12} className={syncingThreads ? "animate-spin" : ""} />
            <span>{syncingThreads ? "Syncing..." : "Sync Threads"}</span>
          </button>

          <button
            onClick={() => refetch()}
            className="p-1.5 rounded-lg bg-white/[0.03] hover:bg-white/[0.06] border border-white/[0.08] text-slate-400 hover:text-slate-200 transition-colors cursor-pointer"
            title="Refresh history"
          >
            <RefreshCw size={14} className={loading ? "animate-spin" : ""} />
          </button>
        </div>
      </div>

      {/* History Grid List */}
      {loading && jobs.length === 0 ? (
        <div className="bg-[var(--surface)] border border-[var(--border-hairline)] rounded-xl p-12 flex flex-col items-center justify-center space-y-2">
          <RefreshCw className="w-5 h-5 text-slate-400 animate-spin" />
          <p className="text-xs text-slate-400 font-mono">Loading saved records...</p>
        </div>
      ) : jobs.length === 0 ? (
        <div className="bg-[var(--surface)] border border-[var(--border-hairline)] rounded-xl p-12 text-center space-y-2.5">
          <div className="w-10 h-10 rounded-lg bg-white/[0.04] text-slate-400 border border-white/[0.08] flex items-center justify-center mx-auto">
            <History size={18} />
          </div>
          <h4 className="text-sm font-semibold text-slate-200">No JD history found</h4>
          <p className="text-xs text-slate-400 max-w-sm mx-auto">
            {searchTerm ? "No job records match your search query." : "You haven't analyzed any job descriptions matching this criteria."}
          </p>
        </div>
      ) : (
        <div className={`grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 transition-opacity duration-150 ${loading ? "opacity-60" : "opacity-100"}`}>
          {jobs.map((job, idx) => {
            const isSent =
              job.Status === "Outreach Sent" ||
              job.Status?.includes("Outreach Sent") ||
              Boolean(job.sent_emails && job.sent_emails.length > 0) ||
              Boolean(job.outreach_history && job.outreach_history.length > 0);
            const isAutoApplied =
              job.Status?.toLowerCase().includes("auto-applied") || Boolean(job.autoApplied);
            const score = typeof job.Score === "number" ? job.Score : 0;

            const displayStatus = isAutoApplied
              ? "Auto-applied"
              : isSent
              ? "Outreach sent"
              : job.Status || "Pending";

            const recordId = job._id || job.id || job.ReferenceURL;
            return (
              <div
                key={recordId || idx}
                onClick={() => router.push(`/jd-automation/history/${encodeURIComponent(recordId)}`)}
                className="bg-[var(--surface)] hover:bg-[var(--surface-raised)] border border-[var(--border-hairline)] hover:border-white/[0.12] rounded-xl p-4 sm:p-5 space-y-3.5 cursor-pointer transition-colors group flex flex-col justify-between"
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-mono px-2 py-0.5 rounded-md bg-white/[0.04] border border-white/[0.08] text-slate-300 truncate max-w-[150px]">
                      {job.Company}
                    </span>
                    <span className={`text-[10px] font-mono px-2 py-0.5 rounded-md border ${
                      isAutoApplied
                        ? "bg-emerald-500/10 text-emerald-300 border-emerald-500/20"
                        : isSent
                        ? "bg-emerald-500/10 text-emerald-400 border-emerald-500/20"
                        : job.Status === "Filtered"
                        ? "bg-blue-500/10 text-blue-300 border-blue-500/20"
                        : "bg-white/[0.04] text-slate-300 border-white/[0.08]"
                    }`}>
                      {displayStatus}
                    </span>
                  </div>

                  <div>
                    <h3 className="text-sm font-semibold text-slate-100 group-hover:text-blue-300 transition-colors line-clamp-1 leading-snug">
                      {job.Title}
                    </h3>
                    <div className="flex items-center gap-1.5 mt-1 text-slate-400 text-xs">
                      <MapPin size={12} className="text-slate-500 shrink-0" />
                      <span className="truncate">{job.Location || "Remote"}</span>
                    </div>
                  </div>

                  {/* Email Thread Outcome & AI Score */}
                  {job.latestEmailThread && (
                    <div className="bg-black/30 p-2.5 rounded-lg border border-white/[0.06] space-y-1.5">
                      <EmailThreadBadge thread={job.latestEmailThread} compact />
                      {job.latestEmailThread.aiAnalysis?.summary && (
                        <p className="text-[11px] text-slate-400 line-clamp-2">
                          {job.latestEmailThread.aiAnalysis.summary}
                        </p>
                      )}
                    </div>
                  )}

                  {/* Match score bar */}
                  <div className="bg-black/30 p-2.5 rounded-lg border border-white/[0.06] space-y-1.5">
                    <div className="flex justify-between items-center text-xs">
                      <span className="text-slate-400 text-[11px]">Fit score</span>
                      <span className="font-mono font-semibold tabular-nums text-xs text-slate-200">
                        {score > 0 ? `${score}%` : "Not scored"}
                      </span>
                    </div>
                    <div className="w-full bg-white/[0.06] h-1.5 rounded-full overflow-hidden">
                      <div 
                        className="bg-blue-500 h-full rounded-full transition-all" 
                        style={{ width: `${score}%` }}
                      />
                    </div>
                  </div>
                </div>

                <div className="pt-3 border-t border-white/[0.06] flex items-center justify-between gap-2 text-xs mt-auto">
                  <span className="text-[11px] text-slate-500 flex items-center gap-1 font-mono tabular-nums">
                    <Clock size={11} />
                    {job.updated_at ? new Date(job.updated_at).toLocaleDateString() : "Saved"}
                  </span>

                  <div className="flex items-center gap-2">
                    {job.latestEmailThread && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          const th = job.latestEmailThread!;
                          const isFail = th.status === "bounced" || th.status === "silent_failed";
                          setActiveModalThread({
                            thread: th,
                            mode: th.status === "bounced" ? "retry" : "reply",
                            description: job.Description,
                          });
                        }}
                        className={`px-2 py-1 rounded-md text-[11px] font-medium border cursor-pointer ${
                          job.latestEmailThread.status === "bounced" || job.latestEmailThread.status === "silent_failed"
                            ? "bg-amber-500/15 text-amber-300 border-amber-500/30 hover:bg-amber-500/25"
                            : "bg-blue-500/15 text-blue-300 border-blue-500/30 hover:bg-blue-500/25"
                        }`}
                      >
                        {job.latestEmailThread.status === "bounced"
                          ? "Retry"
                          : job.latestEmailThread.status === "silent_failed"
                          ? "Follow up"
                          : "Reply"}
                      </button>
                    )}
                    <span className="text-blue-400 font-medium flex items-center gap-1 text-xs group-hover:text-blue-300 transition-colors">
                      View thread <ChevronRight size={12} />
                    </span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Pagination Controls */}
      {totalItems > 0 && (
        <div className="pt-4 border-t border-white/[0.06] flex justify-center">
          <Pagination
            currentPage={currentPage}
            totalPages={totalPages}
            totalItems={totalItems}
            pageSize={pageSize}
            pageSizeOptions={[12, 24, 48, 96]}
            itemLabel="records"
            onPageChange={(p) => setCurrentPage(p)}
            onPageSizeChange={(sz) => {
              setPageSize(sz);
              setCurrentPage(1);
            }}
          />
        </div>
      )}
      <EmailThreadActionModal
        isOpen={Boolean(activeModalThread)}
        onClose={() => setActiveModalThread(null)}
        thread={activeModalThread?.thread || null}
        initialMode={activeModalThread?.mode || "reply"}
        jobDescription={activeModalThread?.description || ""}
        onSent={() => refetch()}
      />
    </div>
  );
}
