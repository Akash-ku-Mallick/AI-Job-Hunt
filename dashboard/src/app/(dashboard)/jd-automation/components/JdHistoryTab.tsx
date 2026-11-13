"use client";

import React, { useState, useEffect } from "react";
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
import { toast } from "react-hot-toast";
import { Job } from "../types";
import { useGetJdHistoryQuery } from "@/lib/store/api/jdAutomationApi";
import { Pagination } from "@/components/Pagination";

interface JdHistoryTabProps {
  onLoadJobForFollowUp: (job: Job) => void;
}

export default function JdHistoryTab({ onLoadJobForFollowUp }: JdHistoryTabProps) {
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(12);
  const [searchTerm, setSearchTerm] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("ALL");
  const [selectedHistoryJob, setSelectedHistoryJob] = useState<Job | null>(null);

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

            return (
              <div
                key={job._id || job.id || idx}
                onClick={() => setSelectedHistoryJob(job)}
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

                <div className="pt-3 border-t border-white/[0.06] flex items-center justify-between text-xs mt-auto">
                  <span className="text-[11px] text-slate-500 flex items-center gap-1 font-mono tabular-nums">
                    <Clock size={11} />
                    {job.updated_at ? new Date(job.updated_at).toLocaleDateString() : "Saved"}
                  </span>

                  <span className="text-blue-400 font-medium flex items-center gap-1 text-xs group-hover:text-blue-300 transition-colors">
                    View record <ChevronRight size={12} />
                  </span>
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

      {/* History Detail Modal */}
      {selectedHistoryJob && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-[var(--surface)] border border-white/[0.1] rounded-xl max-w-3xl w-full max-h-[90vh] overflow-y-auto p-5 sm:p-6 space-y-5 shadow-2xl relative">
            
            {/* Header */}
            <div className="flex items-start justify-between border-b border-white/[0.06] pb-4">
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-[10px] font-mono font-medium px-2 py-0.5 rounded-md bg-white/[0.04] border border-white/[0.08] text-slate-300 uppercase">
                    Stored record detail
                  </span>
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded-md bg-white/[0.04] border border-white/[0.08] text-slate-400">
                    {selectedHistoryJob.Status}
                  </span>
                </div>
                <h2 className="text-lg font-semibold text-white mt-1.5">{selectedHistoryJob.Title}</h2>
                <div className="text-xs text-slate-400 flex items-center gap-1.5 mt-0.5">
                  <Building2 size={13} className="text-slate-500" />
                  <span>{selectedHistoryJob.Company}</span>
                </div>
                {(() => {
                  const lastEmailEntry = (selectedHistoryJob.outreach_history || [])
                    .filter((e) => e.channel === "email")
                    .slice(-1)[0];
                  if (!lastEmailEntry) return null;
                  const resumeLabel = !lastEmailEntry.resume
                    ? "Not recorded"
                    : lastEmailEntry.resume.mode === "tailored"
                    ? `Tailored — ${lastEmailEntry.resume.filename || "tailored resume"}`
                    : lastEmailEntry.resume.mode === "none"
                    ? "No attachment"
                    : "Original resume";
                  return (
                    <div className="text-[11px] text-slate-400 flex items-center gap-1.5 mt-1">
                      <FileText size={12} className="text-slate-500" />
                      <span className="text-slate-500">Resume last used:</span>
                      <span className="text-slate-300 font-mono text-[10px]">{resumeLabel}</span>
                    </div>
                  );
                })()}
              </div>

              <button
                onClick={() => setSelectedHistoryJob(null)}
                className="p-1.5 rounded-lg bg-white/[0.03] border border-white/[0.08] text-slate-400 hover:text-white"
                aria-label="Close"
              >
                <X size={16} />
              </button>
            </div>

            {/* Quick Action: Reload into Outreach Suite for Follow-Up */}
            <div className="bg-blue-500/[0.04] border border-blue-500/20 rounded-lg p-3.5 flex flex-col sm:flex-row items-center justify-between gap-3">
              <div>
                <h4 className="text-xs font-semibold text-slate-200">
                  Follow-up outreach action
                </h4>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  Load this stored JD directly into Outreach Suite to draft a tailored follow-up message.
                </p>
              </div>

              <button
                onClick={() => {
                  onLoadJobForFollowUp(selectedHistoryJob);
                  setSelectedHistoryJob(null);
                  toast.success(`Loaded ${selectedHistoryJob.Title} into Outreach Suite`);
                }}
                className="bg-blue-600 hover:bg-blue-500 text-white font-medium px-3.5 py-1.5 rounded-lg text-xs flex items-center gap-1.5 transition-colors shrink-0 cursor-pointer"
              >
                <Send size={13} />
                Load for follow-up
              </button>
            </div>

            {/* CV Match & AI Reasoning */}
            <div className="bg-black/30 border border-white/[0.06] rounded-lg p-3.5 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-300">
                  CV match score & reasoning
                </span>
                <span className="text-xs font-mono font-semibold tabular-nums text-slate-200">
                  {selectedHistoryJob.Score || 0}% match
                </span>
              </div>
              
              {selectedHistoryJob.reasoning && (
                <p className="text-xs text-slate-300 leading-relaxed bg-white/[0.02] p-3 rounded-lg border border-white/[0.06]">
                  {selectedHistoryJob.reasoning}
                </p>
              )}

              {selectedHistoryJob.prepTopics && selectedHistoryJob.prepTopics.length > 0 && (
                <div className="space-y-1.5 pt-1">
                  <span className="text-[11px] font-medium text-slate-400 block">Interview topics to prep:</span>
                  <div className="flex flex-wrap gap-1.5">
                    {selectedHistoryJob.prepTopics.map((topic, i) => (
                      <span key={i} className="text-[10px] font-mono px-2 py-0.5 rounded-md bg-white/[0.04] border border-white/[0.08] text-slate-300">
                        {topic}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Sent Outreach Messages Log */}
            <div className="space-y-2.5">
              <h4 className="text-xs font-medium text-slate-300 flex items-center gap-1.5">
                <Mail size={13} className="text-slate-400" />
                Sent outreach history log
              </h4>

              {selectedHistoryJob.outreach_history && selectedHistoryJob.outreach_history.length > 0 ? (
                <div className="space-y-2.5">
                  {selectedHistoryJob.outreach_history.map((entry, eIdx) => (
                    <div key={eIdx} className="bg-black/30 border border-white/[0.06] rounded-lg p-3.5 space-y-2 text-xs">
                      <div className="flex items-center justify-between border-b border-white/[0.06] pb-2">
                        <div className="flex items-center gap-2">
                          <span className="font-medium text-blue-400 font-mono text-xs">
                            {entry.channel === "whatsapp" ? "WhatsApp pitch" : "Email sent"}
                          </span>
                          <span className="text-slate-400 font-mono text-[11px]">To: {entry.to}</span>
                        </div>
                        <span className="text-[10px] text-slate-500 font-mono tabular-nums">
                          {entry.sentAt ? new Date(entry.sentAt).toLocaleString() : ""}
                        </span>
                      </div>

                      {entry.subject && (
                        <div>
                          <span className="text-slate-500 text-xs">Subject: </span>
                          <span className="text-slate-200 font-medium text-xs">{entry.subject}</span>
                        </div>
                      )}

                      {entry.body && (
                        <div className="bg-black/40 p-3 rounded-lg border border-white/[0.06] font-mono text-[11px] text-slate-300 whitespace-pre-wrap leading-relaxed">
                          {entry.body}
                        </div>
                      )}

                      {entry.channel === "email" && (
                        <div className="flex items-center gap-1.5 text-[10px] text-slate-400 pt-1">
                          <FileText size={11} className="text-slate-500" />
                          <span className="text-slate-500">Resume attached:</span>
                          <span className="text-slate-300 font-mono text-[10px]">
                            {!entry.resume
                              ? "Not recorded"
                              : entry.resume.mode === "tailored"
                              ? `Tailored — ${entry.resume.filename || "tailored resume"}`
                              : entry.resume.mode === "none"
                              ? "No attachment"
                              : "Original resume"}
                          </span>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                <div className="bg-black/20 p-3.5 rounded-lg border border-white/[0.06] text-xs text-slate-500 text-center">
                  No outreach email or message has been sent yet for this position.
                </div>
              )}
            </div>

            {/* Raw JD Text Preview */}
            {selectedHistoryJob.Description && (
              <div className="space-y-1.5 pt-2 border-t border-white/[0.06]">
                <span className="text-xs font-medium text-slate-400 flex items-center gap-1">
                  <FileText size={13} />
                  Raw job description text
                </span>
                <div className="bg-black/40 p-3.5 rounded-lg border border-white/[0.06] text-xs font-mono text-slate-400 max-h-48 overflow-y-auto leading-relaxed whitespace-pre-wrap">
                  {selectedHistoryJob.Description}
                </div>
              </div>
            )}

          </div>
        </div>
      )}
    </div>
  );
}
