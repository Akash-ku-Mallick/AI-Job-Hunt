"use client";

import React, { useState, useEffect } from "react";
import { X, Send, Sparkles, RefreshCw, AlertTriangle, CheckCircle2, Mail, Loader2, ExternalLink } from "lucide-react";
import toast from "react-hot-toast";
import { SerializedEmailThread } from "@/app/lib/emailThreads";
import EmailThreadBadge from "./EmailThreadBadge";

export interface AlternateContact {
  _id: string;
  name: string;
  title?: string;
  email: string;
  emailLabel?: string;
  linkedinUrl?: string;
}

interface EmailThreadActionModalProps {
  isOpen: boolean;
  onClose: () => void;
  thread: SerializedEmailThread | null;
  initialMode?: "reply" | "retry";
  alternateContacts?: AlternateContact[];
  jobDescription?: string;
  onSent?: () => void;
}

export default function EmailThreadActionModal({
  isOpen,
  onClose,
  thread,
  initialMode = "reply",
  alternateContacts = [],
  jobDescription = "",
  onSent,
}: EmailThreadActionModalProps) {
  const isFailed =
    thread?.status === "bounced" ||
    thread?.status === "silent_failed" ||
    thread?.delivery?.status === "bounced";

  const [mode, setMode] = useState<"reply" | "retry">(initialMode);
  const [toEmail, setToEmail] = useState("");
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [resumeMode, setResumeMode] = useState<"current" | "none">("none");
  const [sending, setSending] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [liveThread, setLiveThread] = useState<SerializedEmailThread | null>(thread);

  useEffect(() => {
    setLiveThread(thread);
    if (!thread) return;
    const defaultMode =
      initialMode === "retry" || thread.status === "bounced" ? "retry" : "reply";
    setMode(defaultMode);

    const msgs = thread.messages || [];
    const firstOut = msgs.find((m) => m.direction === "out");
    const lastIn = [...msgs].reverse().find((m) => m.direction === "in" && m.kind !== "bounce");

    if (defaultMode === "retry") {
      const alt = alternateContacts.find(
        (c) => c.email && c.email.toLowerCase() !== (thread.toEmail || "").toLowerCase()
      );
      setToEmail(alt?.email || "");
      setSubject(firstOut?.subject || thread.subject || `Application for ${thread.jobTitle || "Role"}`);
      setBody(firstOut?.bodyText || "");
      setResumeMode("current");
    } else {
      const replyTarget = lastIn?.from || thread.toEmail || "";
      setToEmail(replyTarget);
      const baseSubj = thread.subject || firstOut?.subject || `Application for ${thread.jobTitle || "Role"}`;
      setSubject(baseSubj.toLowerCase().startsWith("re:") ? baseSubj : `Re: ${baseSubj}`);
      setBody(thread.aiAnalysis?.suggestedReply || "");
      setResumeMode("none");
    }
  }, [thread, initialMode, alternateContacts]);

  if (!isOpen || !liveThread) return null;

  const msgs = liveThread.messages || [];
  const lastIn = [...msgs].reverse().find((m) => m.direction === "in" && m.kind !== "bounce");
  const lastOut = [...msgs].reverse().find((m) => m.direction === "out");

  const handleGenerateAiDraft = async () => {
    setGenerating(true);
    try {
      const res = await fetch("/api/jd-automation/write-message", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: "followup",
          title: liveThread.jobTitle || "Role",
          company: liveThread.company || "Company",
          description: jobDescription,
          previous: lastIn
            ? {
                subject: lastIn.subject,
                body: `Their reply: ${lastIn.bodyText || lastIn.snippet || ""}\n\nOur previous message: ${lastOut?.bodyText || ""}`,
              }
            : lastOut
            ? { subject: lastOut.subject, body: lastOut.bodyText, sentAt: String(lastOut.at || "") }
            : null,
          currentDraft: body,
        }),
      });
      const json = await res.json();
      if (res.ok && json.body) {
        setBody(json.body);
        if (mode === "retry" && json.subject) setSubject(json.subject);
        toast.success("AI draft updated");
      } else {
        toast.error(json.error || "Could not generate AI draft");
      }
    } catch {
      toast.error("Failed to generate AI draft");
    } finally {
      setGenerating(false);
    }
  };

  const handleReanalyze = async () => {
    setAnalyzing(true);
    try {
      const res = await fetch("/api/email/threads", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "analyze", threadId: liveThread._id }),
      });
      const json = await res.json();
      if (res.ok && json.success) {
        setLiveThread((prev) =>
          prev
            ? {
                ...prev,
                status: json.status || prev.status,
                aiAnalysis: json.aiAnalysis || prev.aiAnalysis,
              }
            : prev
        );
        if (json.aiAnalysis?.suggestedReply && !body) {
          setBody(json.aiAnalysis.suggestedReply);
        }
        toast.success("Thread re-scored by AI pipeline");
        onSent?.();
      } else {
        toast.error(json.error || "Re-analysis failed");
      }
    } catch {
      toast.error("Network error re-analyzing thread");
    } finally {
      setAnalyzing(false);
    }
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!toEmail.trim() || !body.trim()) {
      toast.error("Recipient email and message body are required.");
      return;
    }

    setSending(true);
    try {
      const replyTargetId =
        mode === "reply"
          ? lastIn?.messageId || lastOut?.messageId || liveThread.rootMessageId
          : undefined;
      const refs =
        mode === "reply"
          ? Array.from(new Set([...(liveThread.messageIds || []), replyTargetId].filter(Boolean)))
          : undefined;

      const res = await fetch("/api/email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          jobTitle: liveThread.jobTitle || "Role",
          company: liveThread.company || "Company",
          contactEmail: toEmail.trim(),
          subject: subject.trim(),
          emailBody: body.trim(),
          referenceUrl: liveThread.jobRef || "",
          resumeMode,
          forceSend: true,
          ...(mode === "reply"
            ? {
                inReplyTo: replyTargetId,
                references: refs,
                threadId: liveThread._id,
              }
            : {}),
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        toast.error(json.error || "Failed to send email");
        return;
      }
      toast.success(
        mode === "reply"
          ? `Sent reply in thread to ${toEmail}`
          : `Sent outreach to alternate email ${toEmail}`
      );
      onSent?.();
      onClose();
    } catch {
      toast.error("Network error sending email");
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
      <div className="bg-[#141720] border border-white/[0.1] rounded-2xl w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden shadow-2xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 p-4 sm:p-5 border-b border-white/[0.08]">
          <div className="space-y-1.5 min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <Mail size={15} className="text-blue-400 shrink-0" />
              <h3 className="text-sm font-semibold text-slate-100 truncate">
                {liveThread.company || "Company"} — {liveThread.jobTitle || "Outreach Thread"}
              </h3>
              <EmailThreadBadge thread={liveThread} />
            </div>
            <p className="text-[11px] font-mono text-slate-400 truncate">
              To: {liveThread.toEmail} {liveThread.rootMessageId ? `· ID: ${liveThread.rootMessageId}` : ""}
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleReanalyze}
              disabled={analyzing}
              className="px-2.5 py-1.5 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] text-[11px] font-medium text-slate-300 flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <RefreshCw size={12} className={analyzing ? "animate-spin text-blue-400" : ""} />
              <span>{analyzing ? "Scoring..." : "Re-score AI"}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg hover:bg-white/[0.08] text-slate-400 hover:text-white cursor-pointer"
            >
              <X size={16} />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
          {/* AI Thread Diagnosis */}
          {liveThread.aiAnalysis && (
            <div
              className={`rounded-xl border p-3.5 space-y-1.5 ${
                isFailed
                  ? "bg-rose-950/20 border-rose-500/25"
                  : "bg-blue-950/20 border-blue-500/25"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-100 flex items-center gap-1.5">
                  {isFailed ? (
                    <AlertTriangle size={13} className="text-amber-400" />
                  ) : (
                    <CheckCircle2 size={13} className="text-emerald-400" />
                  )}
                  <span>AI Thread Analysis ({liveThread.aiAnalysis.outcome || "PENDING"})</span>
                </span>
                {liveThread.aiAnalysis.recommendedAction && (
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-black/40 border border-white/[0.08] text-slate-300">
                    Next: {liveThread.aiAnalysis.recommendedAction.replace(/_/g, " ")}
                  </span>
                )}
              </div>
              {liveThread.aiAnalysis.summary && (
                <p className="text-xs text-slate-200">{liveThread.aiAnalysis.summary}</p>
              )}
              {liveThread.aiAnalysis.whatWorkedOrFailed && (
                <p className="text-[11px] text-slate-400">{liveThread.aiAnalysis.whatWorkedOrFailed}</p>
              )}
            </div>
          )}

          {/* Thread Messages */}
          {msgs.length > 0 && (
            <div className="space-y-2">
              <p className="text-[11px] font-mono uppercase tracking-wider text-slate-400">
                Conversation ({msgs.length} message{msgs.length === 1 ? "" : "s"})
              </p>
              <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                {msgs.map((m, idx) => (
                  <div
                    key={idx}
                    className={`rounded-lg border p-3 text-xs ${
                      m.direction === "out"
                        ? "bg-emerald-500/5 border-emerald-500/20 ml-4"
                        : m.kind === "bounce"
                        ? "bg-rose-500/10 border-rose-500/25 mr-4"
                        : "bg-black/40 border-white/[0.08] mr-4"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-[10px] font-mono text-slate-400 mb-1">
                      <span className="font-semibold text-slate-200">
                        {m.direction === "out" ? `You (${m.from || "sender"})` : m.from || "Recipient"}
                        {m.kind === "bounce" ? " · BOUNCE DSN" : ""}
                      </span>
                      <span>{m.at ? new Date(m.at).toLocaleString() : ""}</span>
                    </div>
                    <p className="text-[11px] text-slate-300 whitespace-pre-wrap leading-relaxed">
                      {(m.bodyText || m.snippet || "").slice(0, 1200)}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Action Mode Switcher */}
          <div className="flex items-center gap-2 border-t border-white/[0.06] pt-4">
            <button
              type="button"
              onClick={() => setMode("reply")}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium border cursor-pointer ${
                mode === "reply"
                  ? "bg-blue-600 text-white border-blue-500"
                  : "bg-black/30 text-slate-400 border-white/[0.08] hover:text-slate-200"
              }`}
            >
              {isFailed ? "Follow up in same thread" : "Reply in same thread"}
            </button>
            <button
              type="button"
              onClick={() => setMode("retry")}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium border cursor-pointer ${
                mode === "retry"
                  ? "bg-amber-600 text-white border-amber-500"
                  : "bg-black/30 text-slate-400 border-white/[0.08] hover:text-slate-200"
              }`}
            >
              Retry with alternate email
            </button>
          </div>

          {/* Alternate contact picker in retry mode */}
          {mode === "retry" && alternateContacts.length > 0 && (
            <div className="space-y-1.5">
              <p className="text-[11px] text-slate-400">Known contacts at {liveThread.company}:</p>
              <div className="flex flex-wrap gap-1.5">
                {alternateContacts.map((c) => (
                  <div key={c._id} className="inline-flex items-center gap-1">
                    {c.email && (
                      <button
                        type="button"
                        onClick={() => setToEmail(c.email)}
                        className={`px-2 py-1 rounded-md text-[11px] font-mono border cursor-pointer ${
                          toEmail.toLowerCase() === c.email.toLowerCase()
                            ? "bg-blue-500/20 border-blue-500/40 text-blue-200"
                            : "bg-black/30 border-white/[0.08] text-slate-300 hover:border-white/20"
                        }`}
                      >
                        {c.name} ({c.email}) · {c.emailLabel}
                      </button>
                    )}
                    {c.linkedinUrl && (
                      <a
                        href={c.linkedinUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="p-1 rounded bg-sky-500/10 border border-sky-500/20 text-sky-300 hover:text-sky-200"
                        title={`LinkedIn: ${c.name}`}
                      >
                        <ExternalLink size={11} />
                      </a>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Compose Form */}
          <form onSubmit={handleSend} className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-slate-400 mb-1">Recipient Email</label>
                <input
                  type="email"
                  value={toEmail}
                  onChange={(e) => setToEmail(e.target.value)}
                  placeholder="recruiter@company.com"
                  required
                  className="w-full px-3 py-2 bg-black/40 border border-white/[0.08] rounded-lg text-xs text-slate-100 focus:border-blue-500 focus:outline-none font-mono"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-400 mb-1">Subject</label>
                <input
                  type="text"
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  required
                  className="w-full px-3 py-2 bg-black/40 border border-white/[0.08] rounded-lg text-xs text-slate-100 focus:border-blue-500 focus:outline-none"
                />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-[11px] font-medium text-slate-400">Message</label>
                <button
                  type="button"
                  onClick={handleGenerateAiDraft}
                  disabled={generating}
                  className="text-[11px] text-blue-400 hover:text-blue-300 flex items-center gap-1 cursor-pointer disabled:opacity-50"
                >
                  <Sparkles size={12} className={generating ? "animate-spin" : ""} />
                  <span>{generating ? "Writing..." : "Draft / Rewrite with AI"}</span>
                </button>
              </div>
              <textarea
                rows={6}
                value={body}
                onChange={(e) => setBody(e.target.value)}
                placeholder="Write your reply or follow-up..."
                required
                className="w-full px-3 py-2 bg-black/40 border border-white/[0.08] rounded-lg text-xs text-slate-100 focus:border-blue-500 focus:outline-none leading-relaxed"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={resumeMode === "current"}
                  onChange={(e) => setResumeMode(e.target.checked ? "current" : "none")}
                  className="rounded border-white/20 bg-black/40"
                />
                <span>Attach current resume PDF</span>
              </label>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-3 py-2 rounded-lg border border-white/[0.08] text-xs text-slate-300 hover:bg-white/[0.04] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={sending}
                  className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-xs font-medium text-white flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  {sending ? <Loader2 size={13} className="animate-spin" /> : <Send size={13} />}
                  <span>{sending ? "Sending..." : mode === "reply" ? "Send in Thread" : "Send to Alternate"}</span>
                </button>
              </div>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
