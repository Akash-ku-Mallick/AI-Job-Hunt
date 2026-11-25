"use client";

import { useEffect, useRef, useState } from "react";
import { BadgeCheck, Check, ExternalLink, Inbox, Loader2, Mail, Pencil, RefreshCw, Search, Send, Sparkles, X } from "lucide-react";
import toast from "react-hot-toast";
import { Pagination } from "@/components/Pagination";
import {
  AUTOMATION_QUEUE_POLL_MS,
  AutomationQueueItem,
  AutomationQueueStatus,
  useGetAutomationQueueQuery,
  useResolveRecruiterResultsMutation,
  useUpdateAutomationQueueItemMutation,
} from "@/lib/store/api/automationApi";
import { formatDateTime, getErrorMessage } from "./format";

const TABS: { status: AutomationQueueStatus; label: string }[] = [
  { status: "pending_email", label: "Needs email" },
  { status: "pending_approval", label: "Needs approval" },
  { status: "approved", label: "Approved" },
  { status: "sent", label: "Sent" },
  { status: "skipped", label: "Skipped" },
  { status: "failed", label: "Failed" },
];

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function scoreClass(score: number | null) {
  if (score === null) return "bg-slate-800 text-slate-400 border-slate-700";
  if (score >= 85) return "bg-emerald-500/10 text-emerald-300 border-emerald-500/30";
  if (score >= 70) return "bg-amber-500/10 text-amber-300 border-amber-500/30";
  return "bg-rose-500/10 text-rose-300 border-rose-500/30";
}

const REFETCH_AFTER_MS = 6000;

export default function QueuePanel({
  counts,
  workerOnline,
}: {
  counts?: Partial<Record<AutomationQueueStatus, number>>;
  workerOnline?: boolean;
}) {
  const [status, setStatus] = useState<AutomationQueueStatus>("pending_approval");
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(20);
  const [editing, setEditing] = useState<AutomationQueueItem | null>(null);

  const { data, isLoading, isFetching, isError, refetch } = useGetAutomationQueueQuery(
    { status, page, limit },
    { pollingInterval: AUTOMATION_QUEUE_POLL_MS, refetchOnFocus: true }
  );
  const items = data?.items || [];
  const [resolveResults, { isLoading: resolving }] = useResolveRecruiterResultsMutation();
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);
  const needsEmail = counts?.pending_email ?? 0;

  const checkResults = async () => {
    try {
      await resolveResults().unwrap();
      toast.success("Checking recruiter results - the queue refreshes in a few seconds");
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => refetch(), REFETCH_AFTER_MS);
    } catch (err) {
      toast.error(getErrorMessage(err, "Could not check recruiter results"));
    }
  };

  return (
    <section className="bg-slate-900/80 border border-slate-800/80 rounded-3xl p-5 sm:p-6 shadow-xl space-y-5">
      <div className="flex items-center gap-3">
        <div className="w-10 h-10 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 flex items-center justify-center">
          <Inbox className="w-5 h-5" />
        </div>
        <div>
          <h2 className="text-lg font-bold text-white tracking-tight">Outreach queue</h2>
          <p className="text-xs text-slate-400">Jobs that were not sent automatically. Sending here hands the email to the worker.</p>
        </div>
        <div className="ml-auto flex items-center gap-2">
          {needsEmail > 0 && !workerOnline && (
            <button
              onClick={checkResults}
              disabled={resolving}
              title="The worker is offline: apply finished recruiter searches to the queue now"
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold bg-slate-800 text-slate-200 border border-slate-700 hover:bg-slate-700 disabled:opacity-50 cursor-pointer"
            >
              {resolving ? <Loader2 size={12} className="animate-spin" /> : <RefreshCw size={12} />} Check recruiter results
            </button>
          )}
          {isFetching && !isLoading && <Loader2 size={14} className="animate-spin text-slate-500" />}
        </div>
      </div>

      <div className="flex flex-wrap gap-1.5">
        {TABS.map((tab) => {
          const active = tab.status === status;
          const count = counts?.[tab.status];
          return (
            <button
              key={tab.status}
              onClick={() => {
                setStatus(tab.status);
                setPage(1);
              }}
              className={`flex items-center gap-1.5 whitespace-nowrap px-3.5 py-2 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                active
                  ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/40"
                  : "bg-slate-950 text-slate-400 border-slate-800 hover:text-slate-200"
              }`}
            >
              {tab.label}
              {typeof count === "number" && count > 0 && (
                <span className="text-[10px] font-mono px-1.5 rounded-full bg-slate-800 text-slate-300">{count}</span>
              )}
            </button>
          );
        })}
      </div>

      {isLoading ? (
        <p className="text-sm text-slate-400">Loading queue…</p>
      ) : isError ? (
        <p className="text-sm text-rose-300">Could not load the queue.</p>
      ) : items.length === 0 ? (
        <div className="text-center py-10 text-sm text-slate-500 border border-dashed border-slate-800 rounded-2xl">
          Nothing here.
        </div>
      ) : (
        <div className="@container">
          {/* Header row when the panel itself is wide enough; rows switch on panel width, not viewport */}
          <div className="hidden @4xl:grid grid-cols-12 gap-3 px-4 text-[11px] uppercase tracking-wider text-slate-500 font-bold">
            <span className="col-span-3">Job</span>
            <span className="col-span-1">Score</span>
            <span className="col-span-3">Contact</span>
            <span className="col-span-2">Reason</span>
            <span className="col-span-1">Created</span>
            <span className="col-span-2 text-right">Actions</span>
          </div>
          <ul className="space-y-2 mt-2 max-h-[640px] overflow-y-auto overscroll-contain pr-1">
            {items.map((item) => (
              <QueueRow key={item._id} item={item} onEditDraft={() => setEditing(item)} />
            ))}
          </ul>
          {data && data.total > limit && (
            <Pagination
              currentPage={page}
              totalPages={data.totalPages}
              totalItems={data.total}
              pageSize={limit}
              onPageChange={setPage}
              onPageSizeChange={(size) => {
                setLimit(size);
                setPage(1);
              }}
              itemLabel="jobs"
            />
          )}
        </div>
      )}

      {editing && <EditDraftModal item={editing} onClose={() => setEditing(null)} />}
    </section>
  );
}

function QueueRow({ item, onEditDraft }: { item: AutomationQueueItem; onEditDraft: () => void }) {
  const [updateItem, { isLoading }] = useUpdateAutomationQueueItemMutation();
  const [emailOpen, setEmailOpen] = useState(false);
  const [email, setEmail] = useState(item.contactEmail || "");

  const open = item.status === "pending_email" || item.status === "pending_approval" || item.status === "failed";
  const canSend = item.status === "pending_approval";
  const canRewrite = item.status === "pending_email" || item.status === "pending_approval";
  const source = item.draft?.source;
  const canResearch = item.status === "pending_email";
  const canSkip = open || item.status === "approved";

  const act = async (
    payload: { action: "send"; email?: string } | { action: "skip" } | { action: "set_email"; email: string } | { action: "rewrite" } | { action: "research" },
    success: string
  ) => {
    try {
      await updateItem({ id: item._id, ...payload }).unwrap();
      toast.success(success);
      return true;
    } catch (err) {
      toast.error(getErrorMessage(err, "Update failed"));
      return false;
    }
  };

  const saveEmail = async () => {
    const value = email.trim();
    if (!EMAIL_RE.test(value)) {
      toast.error("Enter a valid email address");
      return;
    }
    if (await act({ action: "set_email", email: value }, "Email saved - ready for approval")) setEmailOpen(false);
  };

  return (
    <li className="rounded-2xl bg-slate-950/60 border border-slate-800 p-4 @4xl:grid @4xl:grid-cols-12 @4xl:gap-3 @4xl:items-center space-y-3 @4xl:space-y-0">
      <div className="@4xl:col-span-3 min-w-0">
        <p className="text-sm font-semibold text-slate-100 truncate" title={item.title}>
          {item.jobRef ? (
            <a href={item.jobRef} target="_blank" rel="noopener noreferrer" className="hover:text-indigo-300 inline-flex items-center gap-1">
              {item.title || "Untitled role"} <ExternalLink size={12} className="shrink-0 text-slate-500" />
            </a>
          ) : (
            item.title || "Untitled role"
          )}
        </p>
        <p className="text-xs text-slate-400 truncate">
          {item.company}
          {item.location ? ` · ${item.location}` : ""}
        </p>
        {source && (
          <span
            className={`inline-block mt-1 text-[10px] font-bold px-1.5 py-0.5 rounded-full border ${
              source === "ai" || source === "repaired"
                ? "bg-violet-500/10 text-violet-300 border-violet-500/30"
                : "bg-slate-800 text-slate-400 border-slate-700"
            }`}
            title={item.draft?.archetype ? `Style: ${item.draft.archetype}` : undefined}
          >
            {source === "ai" || source === "repaired" ? "AI-written" : "Template"}
          </span>
        )}
      </div>

      <div className="@4xl:col-span-1">
        <span className={`text-xs font-mono font-bold px-2 py-0.5 rounded-full border ${scoreClass(item.score)}`}>
          {item.score === null ? "—" : Math.round(item.score)}
        </span>
      </div>

      <div className="@4xl:col-span-3 min-w-0">
        {emailOpen ? (
          <div className="flex items-center gap-1.5">
            <input
              type="email"
              autoFocus
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") saveEmail();
                if (e.key === "Escape") setEmailOpen(false);
              }}
              placeholder="recruiter@company.com"
              className="min-w-0 flex-1 bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-xs text-slate-100 focus:outline-none focus:border-indigo-500/60"
            />
            <button onClick={saveEmail} disabled={isLoading} title="Save email" className="p-1.5 rounded-lg bg-emerald-600/20 text-emerald-300 border border-emerald-500/40 cursor-pointer disabled:opacity-50">
              <Check size={13} />
            </button>
            <button onClick={() => setEmailOpen(false)} title="Cancel" className="p-1.5 rounded-lg bg-slate-800 text-slate-400 border border-slate-700 cursor-pointer">
              <X size={13} />
            </button>
          </div>
        ) : item.contactEmail ? (
          <div className="flex items-center gap-1.5 min-w-0">
            <Mail size={13} className="text-slate-500 shrink-0" />
            <span className="text-xs text-slate-200 truncate" title={item.contactName || item.contactEmail}>
              {item.contactEmail}
            </span>
            {item.emailVerified ? (
              <span className="flex items-center gap-0.5 text-[10px] font-bold text-emerald-300 shrink-0">
                <BadgeCheck size={12} /> verified
              </span>
            ) : (
              <span className="text-[10px] font-bold text-amber-300 shrink-0">unverified</span>
            )}
          </div>
        ) : (
          <span className="text-xs text-slate-500">No email yet</span>
        )}
      </div>

      <div className="@4xl:col-span-2 min-w-0">
        <p className="text-xs text-slate-400 line-clamp-2" title={item.error || item.reason}>
          {item.error ? <span className="text-rose-300">{item.error}</span> : item.reason || "—"}
        </p>
      </div>

      <div className="@4xl:col-span-1 text-xs text-slate-500 font-mono">
        {formatDateTime(item.status === "sent" ? item.sentAt || item.createdAt : item.createdAt)}
      </div>

      <div className="@4xl:col-span-2 flex flex-wrap @4xl:justify-end gap-1.5">
        {canSend && (
          <button
            onClick={() => act({ action: "send" }, "Approved - the worker will send it shortly")}
            disabled={isLoading}
            className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-bold bg-indigo-600 hover:bg-indigo-500 text-white disabled:opacity-50 cursor-pointer"
          >
            <Send size={12} /> Send
          </button>
        )}
        {open && !emailOpen && (
          <button
            onClick={() => {
              setEmail(item.contactEmail || "");
              setEmailOpen(true);
            }}
            className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-bold bg-slate-800 text-slate-200 border border-slate-700 hover:bg-slate-700 cursor-pointer"
          >
            <Mail size={12} /> {item.contactEmail ? "Change email" : "Set email"}
          </button>
        )}
        {open && (
          <button
            onClick={onEditDraft}
            className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-bold bg-slate-800 text-slate-200 border border-slate-700 hover:bg-slate-700 cursor-pointer"
          >
            <Pencil size={12} /> Draft
          </button>
        )}
        {canRewrite && (
          <button
            onClick={() => act({ action: "rewrite" }, "Draft rewritten")}
            disabled={isLoading}
            title="Write a fresh draft with AI"
            className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-bold bg-violet-600/15 text-violet-300 border border-violet-500/30 hover:bg-violet-600/25 disabled:opacity-50 cursor-pointer"
          >
            {isLoading ? <Loader2 size={12} className="animate-spin" /> : <Sparkles size={12} />} Rewrite with AI
          </button>
        )}
        {canResearch && (
          <button
            onClick={() => act({ action: "research" }, "Searching again - use Check recruiter results in a minute or two")}
            disabled={isLoading}
            title="Start a new recruiter search for this job"
            className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-bold bg-slate-800 text-slate-200 border border-slate-700 hover:bg-slate-700 disabled:opacity-50 cursor-pointer"
          >
            <Search size={12} /> Search again
          </button>
        )}
        {canSkip && (
          <button
            onClick={() => act({ action: "skip" }, "Skipped")}
            disabled={isLoading}
            className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-bold bg-rose-600/15 text-rose-300 border border-rose-500/30 hover:bg-rose-600/25 disabled:opacity-50 cursor-pointer"
          >
            <X size={12} /> Skip
          </button>
        )}
      </div>
    </li>
  );
}

function EditDraftModal({ item, onClose }: { item: AutomationQueueItem; onClose: () => void }) {
  const [updateItem, { isLoading }] = useUpdateAutomationQueueItemMutation();
  const [subject, setSubject] = useState(item.draft?.subject || "");
  const [body, setBody] = useState(item.draft?.body || "");

  const save = async () => {
    if (!subject.trim() || !body.trim()) {
      toast.error("Subject and body are required");
      return;
    }
    try {
      await updateItem({ id: item._id, action: "edit_draft", subject, body }).unwrap();
      toast.success("Draft updated");
      onClose();
    } catch (err) {
      toast.error(getErrorMessage(err, "Failed to update draft"));
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4" onClick={onClose}>
      <div
        className="bg-slate-900 border border-slate-800 rounded-2xl max-w-2xl w-full p-5 sm:p-6 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="Edit email draft"
      >
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <h3 className="text-base font-bold text-slate-100">Edit email draft</h3>
            <p className="text-xs text-slate-400 truncate">
              {item.title} · {item.company}
            </p>
          </div>
          <button onClick={onClose} className="text-slate-500 hover:text-slate-300 p-1 rounded-lg cursor-pointer" title="Close">
            <X size={18} />
          </button>
        </div>
        <label className="block space-y-1.5">
          <span className="text-[11px] uppercase tracking-wider text-slate-500 font-bold">Subject</span>
          <input
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-sm text-slate-100 focus:outline-none focus:border-indigo-500/60"
          />
        </label>
        <label className="block space-y-1.5">
          <span className="text-[11px] uppercase tracking-wider text-slate-500 font-bold">Body</span>
          <textarea
            value={body}
            onChange={(e) => setBody(e.target.value)}
            rows={12}
            className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-sm text-slate-100 font-mono leading-relaxed focus:outline-none focus:border-indigo-500/60"
          />
        </label>
        <div className="flex justify-end gap-2">
          <button onClick={onClose} className="px-4 py-2 rounded-xl text-sm font-semibold bg-slate-800 text-slate-300 border border-slate-700 cursor-pointer">
            Cancel
          </button>
          <button
            onClick={save}
            disabled={isLoading}
            className="flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-bold bg-indigo-600 hover:bg-indigo-500 text-white disabled:opacity-50 cursor-pointer"
          >
            {isLoading && <Loader2 size={14} className="animate-spin" />} Save draft
          </button>
        </div>
      </div>
    </div>
  );
}
