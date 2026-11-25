"use client";

import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { ArrowLeft, Check, ClipboardCopy, ExternalLink, Loader2, RefreshCw, Send, Square, X } from "lucide-react";
import toast from "react-hot-toast";
import {
  Draft, InboxView, OutreachTask, Thread,
  useGetInboxQuery, useGetThreadQuery, useRegenerateDraftMutation, useSendReplyMutation, useUpdateDraftMutation,
  useUpdateEnrollmentMutation, useUpdateTaskMutation, useUpdateThreadMutation,
} from "@/lib/store/api/campaignsApi";
import { Btn, Empty, LabelBadge, StateBadge, formatDateTime, formatRelative, getErrorMessage, inputCls } from "../components/ui";

const VIEWS: { v: InboxView; label: string; count?: "unread" | "approvals" | "tasks" }[] = [
  { v: "replies", label: "Replies", count: "unread" },
  { v: "approvals", label: "To review", count: "approvals" },
  { v: "tasks", label: "LinkedIn tasks", count: "tasks" },
  { v: "all", label: "All threads" },
];

export default function InboxPage() {
  return <Suspense fallback={<p className="text-sm text-slate-400">Loading…</p>}><Inbox /></Suspense>;
}

function Inbox() {
  const sp = useSearchParams();
  const initial = (sp.get("view") as InboxView) || "replies";
  const [view, setView] = useState<InboxView>(VIEWS.some((x) => x.v === initial) ? initial : "replies");
  const [selected, setSelected] = useState<string | null>(null);
  const { data, isFetching } = useGetInboxQuery({ view }, { pollingInterval: 30_000, skipPollingIfUnfocused: true });
  const items = data?.items || [];
  const counts = data?.counts;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-1.5 items-center">
        {VIEWS.map((x) => (
          <button key={x.v} onClick={() => { setView(x.v); setSelected(null); }}
            className={`flex items-center gap-1.5 px-3 py-2.5 sm:py-1.5 rounded-lg text-xs font-bold border cursor-pointer ${view === x.v
              ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/40" : "bg-slate-950 text-slate-400 border-slate-800 hover:text-slate-200"}`}>
            {x.label}
            {x.count && (counts?.[x.count] || 0) > 0 && <span className="text-[10px] font-mono px-1.5 rounded-full bg-slate-800 text-slate-200">{counts?.[x.count]}</span>}
          </button>
        ))}
        {isFetching && <Loader2 size={13} className="animate-spin text-slate-500 ml-2" />}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        <div className={`lg:col-span-5 space-y-1.5 lg:max-h-[calc(100vh-240px)] lg:overflow-y-auto pr-1 ${selected ? "hidden lg:block" : ""}`}>
          {items.length === 0 ? <Empty>{view === "replies" ? "No replies yet. They show up here within two minutes of arriving." : "Nothing here."}</Empty>
            : items.map((it: any) => (
              <button key={it._id} onClick={() => setSelected(it._id)}
                className={`w-full text-left rounded-xl border p-3 transition-colors cursor-pointer ${selected === it._id ? "border-emerald-500/50 bg-emerald-500/5" : "border-slate-800 bg-slate-900/70 hover:border-slate-700"}`}>
                {view === "approvals" ? <DraftRow d={it as Draft} /> : view === "tasks" ? <TaskRow t={it as OutreachTask} /> : <ThreadRow t={it as Thread} />}
              </button>
            ))}
        </div>
        <div className={`lg:col-span-7 min-w-0 ${selected ? "" : "hidden lg:block"}`}>
          {selected && (
            <button onClick={() => setSelected(null)} className="lg:hidden mb-3 inline-flex items-center gap-1.5 px-2 py-2 -ml-2 text-xs font-bold text-slate-300 cursor-pointer">
              <ArrowLeft size={14} /> Back to list
            </button>
          )}
          {!selected ? <Empty>Select an item.</Empty>
            : view === "approvals" ? <ApprovalPanel key={selected} draft={items.find((d: any) => d._id === selected)} onDone={() => setSelected(null)} onReplaced={setSelected} />
            : view === "tasks" ? <TaskPanel task={items.find((t: any) => t._id === selected)} onDone={() => setSelected(null)} />
            : <ThreadPanel key={selected} id={selected} />}
        </div>
      </div>
    </div>
  );
}

const personName = (c?: { firstName?: string; lastName?: string } | null, fallback = "") =>
  [c?.firstName, c?.lastName].filter(Boolean).join(" ") || fallback;

function ThreadRow({ t }: { t: Thread }) {
  return (
    <>
      <div className="flex items-center gap-2">
        {t.unread > 0 && <span className="w-2 h-2 rounded-full bg-emerald-400 shrink-0" aria-label="unread" />}
        <span className={`text-sm truncate ${t.unread ? "font-bold text-white" : "font-semibold text-slate-200"}`}>{personName(t.contact, t.toEmail)}</span>
        <LabelBadge label={t.lastLabel} />
        <span className="ml-auto text-[10px] text-slate-500 whitespace-nowrap">{formatRelative(t.lastMessageAt)}</span>
      </div>
      <p className="text-[11px] text-slate-500 truncate">{t.contact?.company} · {t.campaignName}</p>
      <p className="text-xs text-slate-400 truncate mt-0.5">{t.lastDirection === "out" ? "You: " : ""}{t.preview}</p>
    </>
  );
}

function DraftRow({ d }: { d: Draft }) {
  return (
    <>
      <div className="flex items-center gap-2">
        <span className="text-sm font-semibold text-slate-200 truncate">{personName(d.enrollment?.contact, d.enrollment?.toEmail)}</span>
        <span className="text-[10px] px-1.5 rounded bg-slate-800 text-slate-300">{d.kind === "followup" ? `Follow-up ${d.stepIndex}` : "First email"}</span>
        <span className="ml-auto text-[10px] text-slate-500">{d.source}</span>
      </div>
      <p className="text-[11px] text-slate-500 truncate">{d.enrollment?.contact?.company} · {d.campaignName}</p>
      <p className="text-xs text-slate-400 truncate mt-0.5">{d.subject}</p>
    </>
  );
}

function TaskRow({ t }: { t: OutreachTask }) {
  return (
    <>
      <div className="flex items-center gap-2">
        <span className="text-sm font-semibold text-slate-200 truncate">{personName(t.contact)}</span>
        <span className="ml-auto text-[10px] text-slate-500">due {formatRelative(t.dueAt)}</span>
      </div>
      <p className="text-[11px] text-slate-500 truncate">{t.contact?.company} · {t.campaignName}</p>
    </>
  );
}

function ThreadPanel({ id }: { id: string }) {
  const { data, isLoading } = useGetThreadQuery(id, { pollingInterval: 30_000, skipPollingIfUnfocused: true });
  const [markThread] = useUpdateThreadMutation();
  const [send, { isLoading: sending }] = useSendReplyMutation();
  const [regen, { isLoading: regenerating }] = useRegenerateDraftMutation();
  const [saveDraft] = useUpdateDraftMutation();
  const [body, setBody] = useState<string | null>(null);
  const thread = data?.thread;
  const reply = data?.drafts.find((d) => d.kind === "reply");

  useEffect(() => {
    if (thread && thread.unread > 0) markThread({ id, read: true });
  }, [thread, id, markThread]);

  if (isLoading || !data || !thread) return <p className="text-sm text-slate-400">Loading…</p>;
  const text = body ?? reply?.body ?? "";
  const hasInbound = data.messages.some((m) => m.direction === "in" && m.kind !== "bounce");

  const onSend = async () => {
    if (!reply) return;
    try {
      await send({ id: reply._id, body: text }).unwrap();
      toast.success("Reply sent in the same thread");
      setBody(null);
    } catch (err) {
      toast.error(getErrorMessage(err, "Send failed"));
    }
  };
  const onRegen = async () => {
    try {
      await regen({ threadId: id }).unwrap();
      setBody(null);
    } catch (err) {
      toast.error(getErrorMessage(err, "Could not write a reply"));
    }
  };

  return (
    <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-4 space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="min-w-0">
          <p className="text-sm font-bold text-white truncate">{thread.subject}</p>
          <p className="text-[11px] text-slate-500">{personName(thread.contact)} · {thread.toEmail} · {thread.contact?.company} · {data.campaign?.name}</p>
        </div>
        <span className="sm:ml-auto flex items-center gap-2">
          {data.enrollment && <StateBadge state={data.enrollment.state} />}
          {thread.status !== "closed"
            ? <Btn onClick={() => markThread({ id, status: "closed" })}><Check size={12} /> Done</Btn>
            : <Btn onClick={() => markThread({ id, status: "open" })}>Reopen</Btn>}
        </span>
      </div>

      <div className="space-y-3">
        {data.messages.map((m) => (
          <div key={m._id} className={`rounded-xl border p-3 ${m.direction === "out" ? "ml-3 sm:ml-6 bg-emerald-500/5 border-emerald-500/20" : "mr-3 sm:mr-6 bg-slate-950/70 border-slate-800"}`}>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-500 mb-1.5">
              <span className="font-semibold text-slate-300">{m.direction === "out" ? "You" : m.fromName || m.from}</span>
              {m.direction === "out" && <span>{m.kind === "initial" ? "first email" : m.kind}</span>}
              {m.classification && <LabelBadge label={m.classification.label} />}
              <span className="ml-auto">{formatDateTime(m.at)}</span>
            </div>
            {m.classification?.summary && <p className="text-[11px] text-emerald-300/80 mb-1">{m.classification.summary}</p>}
            <p className="text-xs text-slate-200 whitespace-pre-wrap break-words">{m.direction === "in" ? (m.newText || m.bodyText) : m.bodyText}</p>
          </div>
        ))}
      </div>

      {hasInbound && (
        <div className="space-y-2 border-t border-slate-800 pt-3">
          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Your reply {reply ? <span className="normal-case font-normal text-slate-500">· drafted by {reply.source}</span> : null}</p>
          {reply ? (
            <>
              <textarea rows={8} className={`${inputCls} text-xs`} value={text} onChange={(e) => setBody(e.target.value)} />
              <div className="flex flex-wrap gap-2">
                <Btn tone="primary" onClick={onSend} disabled={sending || !text.trim()}>{sending ? <Loader2 size={12} className="animate-spin" /> : <Send size={12} />} Send reply</Btn>
                {body !== null && <Btn onClick={async () => { await saveDraft({ id: reply._id, action: "save", body: text }); toast.success("Draft saved"); }}>Save draft</Btn>}
                <Btn onClick={onRegen} disabled={regenerating}>{regenerating ? <Loader2 size={12} className="animate-spin" /> : <RefreshCw size={12} />} Rewrite with AI</Btn>
              </div>
            </>
          ) : (
            <Btn onClick={onRegen} disabled={regenerating}>{regenerating ? <Loader2 size={12} className="animate-spin" /> : <RefreshCw size={12} />} Draft a reply with AI</Btn>
          )}
        </div>
      )}
    </div>
  );
}

function ApprovalPanel({ draft, onDone, onReplaced }: { draft?: Draft; onDone: () => void; onReplaced: (id: string) => void }) {
  const [subject, setSubject] = useState(draft?.subject || "");
  const [body, setBody] = useState(draft?.body || "");
  const [update, { isLoading }] = useUpdateDraftMutation();
  const [regen, { isLoading: regenerating }] = useRegenerateDraftMutation();
  const [stop] = useUpdateEnrollmentMutation();
  if (!draft) return <Empty>This draft is gone (approved elsewhere or stale).</Empty>;
  const approve = async () => {
    try {
      await update({ id: draft._id, action: "approve", subject, body }).unwrap();
      toast.success("Approved: it is sent at the next free slot in the sending window");
      onDone();
    } catch (err) {
      toast.error(getErrorMessage(err, "Could not approve"));
    }
  };
  return (
    <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-4 space-y-3">
      <div>
        <p className="text-sm font-bold text-white">{personName(draft.enrollment?.contact)} <span className="text-slate-500 font-normal">· {draft.enrollment?.toEmail}</span></p>
        <p className="text-[11px] text-slate-500">{draft.enrollment?.contact?.title} at {draft.enrollment?.contact?.company} · {draft.campaignName}</p>
      </div>
      {draft.kind === "email" ? <input className={inputCls} value={subject} onChange={(e) => setSubject(e.target.value)} aria-label="Subject" />
        : <p className="text-xs text-slate-400">{draft.subject} <span className="text-slate-600">(same thread)</span></p>}
      <textarea rows={12} className={`${inputCls} text-xs`} value={body} onChange={(e) => setBody(e.target.value)} aria-label="Body" />
      <div className="flex flex-wrap gap-2">
        <Btn tone="primary" onClick={approve} disabled={isLoading || !body.trim()}><Check size={12} /> Approve</Btn>
        <Btn onClick={async () => { try { const r = await regen({ enrollmentId: draft.enrollmentId }).unwrap(); toast.success("Rewritten"); onReplaced(r.draftId); } catch (err) { toast.error(getErrorMessage(err, "Could not rewrite")); } }} disabled={regenerating}>
          {regenerating ? <Loader2 size={12} className="animate-spin" /> : <RefreshCw size={12} />} Rewrite with AI</Btn>
        <Btn tone="danger" onClick={async () => { await stop({ campaignId: draft.campaignId, enrollmentId: draft.enrollmentId, action: "stop" }); onDone(); }}><Square size={12} /> Don&apos;t contact</Btn>
      </div>
    </div>
  );
}

function TaskPanel({ task, onDone }: { task?: OutreachTask; onDone: () => void }) {
  const [update] = useUpdateTaskMutation();
  if (!task) return <Empty>This task is closed.</Empty>;
  const close = async (status: "done" | "skipped") => { await update({ id: task._id, status }); onDone(); };
  return (
    <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-4 space-y-3">
      <p className="text-sm font-bold text-white">Send a LinkedIn note to {personName(task.contact)}</p>
      <p className="text-[11px] text-slate-500">{task.contact?.title} at {task.contact?.company}</p>
      <pre className="text-xs text-slate-200 whitespace-pre-wrap bg-slate-950/70 border border-slate-800 rounded-xl p-3 font-sans">{task.body}</pre>
      <p className="text-[10px] text-slate-500">{task.body.length}/300 characters</p>
      <div className="flex flex-wrap gap-2">
        <Btn onClick={() => { navigator.clipboard.writeText(task.body); toast.success("Copied"); }}><ClipboardCopy size={12} /> Copy</Btn>
        {task.linkedinUrl && <a href={task.linkedinUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 px-3 py-2.5 sm:py-1.5 rounded-lg text-xs font-bold border bg-slate-800 text-slate-200 border-slate-700"><ExternalLink size={12} /> Open profile</a>}
        <Btn tone="primary" onClick={() => close("done")}><Check size={12} /> Sent it</Btn>
        <Btn onClick={() => close("skipped")}><X size={12} /> Skip</Btn>
      </div>
    </div>
  );
}
