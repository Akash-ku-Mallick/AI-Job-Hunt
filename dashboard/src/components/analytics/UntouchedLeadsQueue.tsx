"use client";

import React, { useState, useEffect, useCallback } from "react";
import {
  Search,
  ExternalLink,
  Mail,
  CheckCircle2,
  XCircle,
  Copy,
  Check,
  Send,
  AlertCircle,
  Filter,
  ArrowUpDown,
  RefreshCw,
  UserCheck,
  Building,
  Sparkles,
} from "lucide-react";
import { useConfirm } from "@/components/ui/ConfirmModalProvider";

export interface ContactInfo {
  id: string;
  name: string;
  title: string;
  email: string;
  isVerified: boolean;
}

export interface QualifiedLead {
  id: string;
  title: string;
  company: string;
  normalizedCompany: string;
  source: string;
  score: number;
  location?: string;
  referenceUrl?: string;
  createdAt: string;
  status: string;
  contacts: ContactInfo[];
  hasReadyEmail: boolean;
}

const PORTAL_COLORS: Record<string, { bg: string; text: string; border: string }> = {
  linkedin: { bg: "bg-blue-500/10", text: "text-blue-400", border: "border-blue-500/20" },
  indeed: { bg: "bg-indigo-500/10", text: "text-indigo-400", border: "border-indigo-500/20" },
  naukri: { bg: "bg-sky-500/10", text: "text-sky-400", border: "border-sky-500/20" },
  hirist: { bg: "bg-emerald-500/10", text: "text-emerald-400", border: "border-emerald-500/20" },
  other: { bg: "bg-slate-500/10", text: "text-slate-400", border: "border-slate-500/20" },
};

export default function UntouchedLeadsQueue() {
  const confirm = useConfirm();

  const [leads, setLeads] = useState<QualifiedLead[]>([]);
  const [stats, setStats] = useState({ totalUntouched: 0, withDirectEmail: 0, needsContact: 0 });
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [sourceFilter, setSourceFilter] = useState("all");
  const [emailFilter, setEmailFilter] = useState<"all" | "true" | "false">("all");
  const [sortField, setSortField] = useState<"score" | "date">("score");
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [copiedEmail, setCopiedEmail] = useState<string | null>(null);
  const [actionLoading, setActionLoading] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const fetchQueue = useCallback(async () => {
    try {
      setLoading(true);
      const params = new URLSearchParams();
      if (sourceFilter !== "all") params.set("source", sourceFilter);
      if (search.trim()) params.set("search", search.trim());
      if (emailFilter !== "all") params.set("hasEmail", emailFilter);
      params.set("sort", sortField);
      params.set("page", page.toString());
      params.set("limit", "25");

      const res = await fetch(`/api/analytics/queue?${params.toString()}`);
      const json = await res.json();

      if (json.success && json.data) {
        setLeads(json.data.jobs || []);
        setStats(json.data.stats || { totalUntouched: 0, withDirectEmail: 0, needsContact: 0 });
        setTotalPages(json.data.totalPages || 1);
      }
    } catch (err) {
      console.error("Error fetching queue:", err);
    } finally {
      setLoading(false);
    }
  }, [sourceFilter, search, emailFilter, sortField, page]);

  useEffect(() => {
    fetchQueue();
  }, [fetchQueue]);

  const copyToClipboard = (email: string) => {
    navigator.clipboard.writeText(email);
    setCopiedEmail(email);
    setTimeout(() => setCopiedEmail(null), 2000);
  };

  const handleSelectAll = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.checked) {
      setSelectedIds(new Set(leads.map((l) => l.id)));
    } else {
      setSelectedIds(new Set());
    }
  };

  const handleToggleSelect = (id: string) => {
    const next = new Set(selectedIds);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setSelectedIds(next);
  };

  const handleMarkOutreach = async (jobId: string, company: string, recipient?: string) => {
    const ok = await confirm({
      title: "Mark Outreach Dispatched",
      description: (
        <div className="space-y-2 text-sm text-slate-300">
          <p>
            Are you sure you want to mark <span className="text-white font-medium">{company}</span> as contacted?
          </p>
          {recipient && (
            <p className="text-xs text-slate-400">
              Recipient logged: <span className="font-mono text-blue-400">{recipient}</span>
            </p>
          )}
          <p className="text-xs text-slate-500">
            This will update the job status to &ldquo;Outreach Sent&rdquo; and record this event in your user activity log.
          </p>
        </div>
      ),
      confirmText: "Mark Contacted",
      variant: "info",
      entityName: company,
    });

    if (!ok) return;

    try {
      setActionLoading(true);
      const res = await fetch("/api/analytics/queue", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "mark_outreach",
          jobId,
          recipientEmail: recipient,
        }),
      });
      const data = await res.json();
      if (data.success) {
        setStatusMessage(`Marked ${company} as Outreach Sent.`);
        setTimeout(() => setStatusMessage(null), 3000);
        setSelectedIds((prev) => {
          const next = new Set(prev);
          next.delete(jobId);
          return next;
        });
        fetchQueue();
      }
    } catch (err) {
      console.error("Error marking outreach:", err);
    } finally {
      setActionLoading(false);
    }
  };

  const handleBatchMarkOutreach = async () => {
    if (selectedIds.size === 0) return;

    const ok = await confirm({
      title: "Batch Mark Outreach Dispatched",
      description: (
        <div className="space-y-2 text-sm text-slate-300">
          <p>
            You have selected <span className="text-white font-semibold">{selectedIds.size}</span> qualified opportunities.
          </p>
          <p className="text-xs text-slate-400">
            Marking these as contacted will advance them in your recruitment funnel and remove them from the untouched queue.
          </p>
        </div>
      ),
      confirmText: `Confirm (${selectedIds.size} Jobs)`,
      variant: "info",
    });

    if (!ok) return;

    try {
      setActionLoading(true);
      const res = await fetch("/api/analytics/queue", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "mark_outreach",
          jobIds: Array.from(selectedIds),
        }),
      });
      const data = await res.json();
      if (data.success) {
        setStatusMessage(`Successfully marked ${selectedIds.size} opportunities as Outreach Sent.`);
        setTimeout(() => setStatusMessage(null), 3500);
        setSelectedIds(new Set());
        fetchQueue();
      }
    } catch (err) {
      console.error("Error batch marking outreach:", err);
    } finally {
      setActionLoading(false);
    }
  };

  const handleDismiss = async (jobId: string, title: string, company: string) => {
    const ok = await confirm({
      title: "Dismiss Opportunity from Queue",
      description: (
        <div className="space-y-2 text-sm text-slate-300">
          <p>
            Are you sure you want to dismiss <span className="text-white font-medium">{title}</span> at <span className="text-white font-medium">{company}</span>?
          </p>
          <p className="text-xs text-slate-400">
            This will record a manual rejection and archive this job from your active feed.
          </p>
        </div>
      ),
      confirmText: "Dismiss Lead",
      variant: "danger",
      entityName: `${title} - ${company}`,
    });

    if (!ok) return;

    try {
      setActionLoading(true);
      const res = await fetch("/api/analytics/queue", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "dismiss",
          jobId,
          reason: "manual_reject",
        }),
      });
      const data = await res.json();
      if (data.success) {
        setStatusMessage(`Dismissed ${company}.`);
        setTimeout(() => setStatusMessage(null), 3000);
        setSelectedIds((prev) => {
          const next = new Set(prev);
          next.delete(jobId);
          return next;
        });
        fetchQueue();
      }
    } catch (err) {
      console.error("Error dismissing lead:", err);
    } finally {
      setActionLoading(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Metrics Banner */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
        <div className="p-4 rounded-xl border border-white/[0.08] bg-[#141720]/80 shadow-sm flex items-center justify-between">
          <div>
            <div className="text-xs font-medium text-slate-400">Untouched Qualified Leads</div>
            <div className="text-2xl font-bold text-slate-100 mt-1">{stats.totalUntouched}</div>
            <div className="text-[11px] text-slate-500 mt-0.5">Score ≥ 70% • Pending Outreach</div>
          </div>
          <div className="w-10 h-10 rounded-lg bg-blue-500/10 border border-blue-500/20 flex items-center justify-center text-blue-400">
            <Sparkles className="w-5 h-5" />
          </div>
        </div>

        <div className="p-4 rounded-xl border border-white/[0.08] bg-[#141720]/80 shadow-sm flex items-center justify-between">
          <div>
            <div className="text-xs font-medium text-slate-400">Ready for Outreach</div>
            <div className="text-2xl font-bold text-emerald-400 mt-1">{stats.withDirectEmail}</div>
            <div className="text-[11px] text-slate-500 mt-0.5">Verified Recruiter Email Available</div>
          </div>
          <div className="w-10 h-10 rounded-lg bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-400">
            <UserCheck className="w-5 h-5" />
          </div>
        </div>

        <div className="p-4 rounded-xl border border-white/[0.08] bg-[#141720]/80 shadow-sm flex items-center justify-between">
          <div>
            <div className="text-xs font-medium text-slate-400">Needs Contact Enrichment</div>
            <div className="text-2xl font-bold text-amber-400 mt-1">{stats.needsContact}</div>
            <div className="text-[11px] text-slate-500 mt-0.5">Direct HR email pending discovery</div>
          </div>
          <div className="w-10 h-10 rounded-lg bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-400">
            <Building className="w-5 h-5" />
          </div>
        </div>
      </div>

      {/* Status Alert Notification */}
      {statusMessage && (
        <div className="px-4 py-2.5 rounded-lg bg-blue-500/10 border border-blue-500/20 text-xs text-blue-300 flex items-center gap-2 transition-all">
          <CheckCircle2 className="w-4 h-4 text-blue-400" />
          <span>{statusMessage}</span>
        </div>
      )}

      {/* Control Toolbar */}
      <div className="p-3.5 rounded-xl border border-white/[0.08] bg-[#141720]/90 shadow-sm space-y-3">
        <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
          {/* Search Input */}
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              placeholder="Filter by title or company..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              className="w-full pl-9 pr-3 py-1.5 rounded-lg bg-black/40 border border-white/[0.08] text-xs text-slate-200 placeholder-slate-500 focus:outline-none focus:border-blue-500"
            />
          </div>

          {/* Batch Action Button */}
          {selectedIds.size > 0 && (
            <div className="flex items-center gap-2">
              <span className="text-xs text-slate-400">
                {selectedIds.size} opportunity(s) selected
              </span>
              <button
                type="button"
                onClick={handleBatchMarkOutreach}
                disabled={actionLoading}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium shadow-sm transition-all"
              >
                <Send className="w-3.5 h-3.5" />
                <span>Mark Selected as Contacted</span>
              </button>
            </div>
          )}
        </div>

        {/* Filter Pills */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/[0.05]">
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            <span className="text-slate-500 font-medium mr-1 flex items-center gap-1">
              <Filter className="w-3 h-3" /> Portal:
            </span>
            {["all", "linkedin", "indeed", "naukri", "hirist", "other"].map((src) => (
              <button
                key={src}
                type="button"
                onClick={() => {
                  setSourceFilter(src);
                  setPage(1);
                }}
                className={`px-2.5 py-1 rounded-md text-[11px] font-medium capitalize transition-all ${
                  sourceFilter === src
                    ? "bg-blue-600 text-white"
                    : "text-slate-400 hover:text-slate-200 bg-white/[0.03] hover:bg-white/[0.06]"
                }`}
              >
                {src}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2 text-xs">
            {/* Email Filter */}
            <div className="flex items-center gap-1 bg-black/40 p-0.5 rounded-lg border border-white/[0.06]">
              <button
                type="button"
                onClick={() => {
                  setEmailFilter("all");
                  setPage(1);
                }}
                className={`px-2 py-0.5 rounded text-[11px] transition-all ${
                  emailFilter === "all" ? "bg-slate-700 text-white" : "text-slate-400 hover:text-slate-200"
                }`}
              >
                All Leads
              </button>
              <button
                type="button"
                onClick={() => {
                  setEmailFilter("true");
                  setPage(1);
                }}
                className={`px-2 py-0.5 rounded text-[11px] transition-all ${
                  emailFilter === "true" ? "bg-emerald-600 text-white" : "text-slate-400 hover:text-slate-200"
                }`}
              >
                With Email
              </button>
              <button
                type="button"
                onClick={() => {
                  setEmailFilter("false");
                  setPage(1);
                }}
                className={`px-2 py-0.5 rounded text-[11px] transition-all ${
                  emailFilter === "false" ? "bg-amber-600 text-white" : "text-slate-400 hover:text-slate-200"
                }`}
              >
                Needs Email
              </button>
            </div>

            {/* Sort Field */}
            <button
              type="button"
              onClick={() => {
                setSortField((prev) => (prev === "score" ? "date" : "score"));
                setPage(1);
              }}
              className="flex items-center gap-1 px-2.5 py-1 rounded-lg border border-white/[0.08] bg-white/[0.02] hover:bg-white/[0.06] text-[11px] text-slate-300 transition-all"
            >
              <ArrowUpDown className="w-3 h-3 text-slate-400" />
              <span>Sort: {sortField === "score" ? "Highest Score" : "Most Recent"}</span>
            </button>

            <button
              type="button"
              onClick={fetchQueue}
              disabled={loading}
              className="p-1.5 rounded-lg border border-white/[0.08] hover:bg-white/[0.06] text-slate-400 hover:text-slate-200 transition-all"
              title="Refresh queue"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            </button>
          </div>
        </div>
      </div>

      {/* Main Table */}
      <div className="rounded-xl border border-white/[0.08] bg-[#141720]/80 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-white/[0.08] bg-white/[0.02] text-slate-400 font-medium">
                <th className="py-3 px-3.5 w-10 text-center">
                  <input
                    type="checkbox"
                    checked={leads.length > 0 && selectedIds.size === leads.length}
                    onChange={handleSelectAll}
                    className="rounded border-white/20 bg-black/40 text-blue-600 focus:ring-0 focus:outline-none"
                  />
                </th>
                <th className="py-3 px-3.5 font-medium">Role & Company</th>
                <th className="py-3 px-3 font-medium">Source</th>
                <th className="py-3 px-3 font-medium text-center">Match Score</th>
                <th className="py-3 px-3.5 font-medium">HR Contact Readiness</th>
                <th className="py-3 px-3.5 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.04]">
              {loading ? (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-slate-400">
                    <RefreshCw className="w-5 h-5 animate-spin mx-auto text-blue-400 mb-2" />
                    <span>Loading untouched qualified opportunities...</span>
                  </td>
                </tr>
              ) : leads.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-slate-400">
                    <AlertCircle className="w-6 h-6 mx-auto text-slate-500 mb-2" />
                    <div className="text-slate-300 font-medium">No untouched leads match the filters.</div>
                    <div className="text-[11px] text-slate-500 mt-1">Try widening your search or portal filters.</div>
                  </td>
                </tr>
              ) : (
                leads.map((job) => {
                  const portalStyle = PORTAL_COLORS[job.source] || PORTAL_COLORS.other;
                  const isSelected = selectedIds.has(job.id);
                  const primaryContact = job.contacts[0] || null;

                  return (
                    <tr
                      key={job.id}
                      className={`hover:bg-white/[0.02] transition-colors ${
                        isSelected ? "bg-blue-900/10" : ""
                      }`}
                    >
                      {/* Checkbox */}
                      <td className="py-3 px-3.5 text-center">
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => handleToggleSelect(job.id)}
                          className="rounded border-white/20 bg-black/40 text-blue-600 focus:ring-0 focus:outline-none"
                        />
                      </td>

                      {/* Title & Company */}
                      <td className="py-3 px-3.5 max-w-xs">
                        <div className="font-medium text-slate-100 truncate flex items-center gap-1.5">
                          <span title={job.title}>{job.title}</span>
                          {job.referenceUrl && (
                            <a
                              href={job.referenceUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-slate-500 hover:text-blue-400 transition-colors"
                              title="Open original posting"
                            >
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          )}
                        </div>
                        <div className="text-slate-400 text-[11px] truncate mt-0.5 flex items-center gap-2">
                          <span className="font-medium text-slate-300">{job.company}</span>
                          {job.location && (
                            <>
                              <span className="text-slate-600">•</span>
                              <span className="text-slate-500 truncate">{job.location}</span>
                            </>
                          )}
                        </div>
                      </td>

                      {/* Source */}
                      <td className="py-3 px-3">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-medium border capitalize ${portalStyle.bg} ${portalStyle.text} ${portalStyle.border}`}
                        >
                          {job.source}
                        </span>
                      </td>

                      {/* Match Score */}
                      <td className="py-3 px-3 text-center">
                        <span
                          className={`inline-flex items-center justify-center font-bold px-2 py-0.5 rounded text-xs ${
                            job.score >= 85
                              ? "bg-emerald-500/10 text-emerald-400 border border-emerald-500/20"
                              : "bg-blue-500/10 text-blue-400 border border-blue-500/20"
                          }`}
                        >
                          {job.score}%
                        </span>
                      </td>

                      {/* HR Contact Readiness */}
                      <td className="py-3 px-3.5">
                        {primaryContact ? (
                          <div className="space-y-1">
                            <div className="flex items-center gap-1.5">
                              <span className="font-medium text-slate-200">{primaryContact.name}</span>
                              {primaryContact.isVerified && (
                                <span className="inline-flex items-center text-[10px] text-emerald-400 bg-emerald-500/10 px-1.5 py-0.2 rounded border border-emerald-500/20">
                                  Verified
                                </span>
                              )}
                            </div>
                            <div className="flex items-center gap-1.5 text-slate-400 text-[11px]">
                              <span className="font-mono text-blue-300 select-all">{primaryContact.email}</span>
                              <button
                                type="button"
                                onClick={() => copyToClipboard(primaryContact.email)}
                                className="p-0.5 hover:text-white transition-colors"
                                title="Copy email address"
                              >
                                {copiedEmail === primaryContact.email ? (
                                  <Check className="w-3 h-3 text-emerald-400" />
                                ) : (
                                  <Copy className="w-3 h-3 text-slate-500 hover:text-slate-300" />
                                )}
                              </button>
                            </div>
                            <div className="text-[10px] text-slate-500 truncate">{primaryContact.title}</div>
                          </div>
                        ) : (
                          <div className="inline-flex items-center gap-1.5 px-2 py-1 rounded bg-amber-500/10 border border-amber-500/20 text-amber-400 text-[11px]">
                            <Mail className="w-3 h-3" />
                            <span>No direct email found</span>
                          </div>
                        )}
                      </td>

                      {/* Actions */}
                      <td className="py-3 px-3.5 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              handleMarkOutreach(
                                job.id,
                                job.company,
                                primaryContact?.email
                              )
                            }
                            disabled={actionLoading}
                            className="px-2.5 py-1 rounded-md bg-blue-600 hover:bg-blue-500 text-white text-[11px] font-medium shadow-sm transition-all flex items-center gap-1"
                            title="Mark as outreach sent"
                          >
                            <Send className="w-3 h-3" />
                            <span>Mark Sent</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => handleDismiss(job.id, job.title, job.company)}
                            disabled={actionLoading}
                            className="p-1 rounded-md text-slate-500 hover:text-rose-400 hover:bg-rose-500/10 transition-colors"
                            title="Dismiss lead"
                          >
                            <XCircle className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Bar */}
        {totalPages > 1 && (
          <div className="px-4 py-3 border-t border-white/[0.08] bg-white/[0.01] flex items-center justify-between text-xs text-slate-400">
            <div>
              Showing page <span className="font-semibold text-white">{page}</span> of{" "}
              <span className="font-semibold text-white">{totalPages}</span>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={page <= 1 || loading}
                className="px-3 py-1 rounded border border-white/[0.08] hover:bg-white/[0.04] disabled:opacity-40 disabled:pointer-events-none transition-all"
              >
                Previous
              </button>
              <button
                type="button"
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                disabled={page >= totalPages || loading}
                className="px-3 py-1 rounded border border-white/[0.08] hover:bg-white/[0.04] disabled:opacity-40 disabled:pointer-events-none transition-all"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
