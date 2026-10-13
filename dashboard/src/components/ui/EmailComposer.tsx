"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AlertTriangle, Loader2, RefreshCw, Send, X } from "lucide-react";
import toast from "react-hot-toast";
import { useSendOutreachEmailMutation } from "@/lib/store/api/emailConfigApi";
import { useGetTailoredResumeQuery, useWriteOutreachMessageMutation } from "@/lib/store/api/jdAutomationApi";
import type { EmailLabel } from "@/lib/store/api/hrFinderApi";

export interface ComposerJob {
  title: string;
  company: string;
  description?: string;
  referenceUrl: string;
}

type ResumeMode = "current" | "tailored" | "none";

const inputCls =
  "w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-sm text-slate-100 placeholder-slate-600 focus:outline-none focus:border-indigo-500/60";

const errorText = (err: unknown, fallback: string) =>
  (err as { data?: { error?: string } })?.data?.error || fallback;

/**
 * Write and send an outreach email to the recruiter the finder found (or you added). The draft comes from the AI
 * writer (your resume profile + this job); sending goes through /api/email, which uses your own mailbox, attaches
 * the resume you pick, records the outreach on the job and refuses a second email to the same person for this job.
 */
export default function EmailComposer({ job, to, recruiterName, recruiterTitle, emailLabel, onClose, onSent }: {
  job: ComposerJob;
  to: string;
  recruiterName?: string | null;
  recruiterTitle?: string | null;
  emailLabel?: EmailLabel | null;
  onClose: () => void;
  onSent: () => void;
}) {
  const [recipient, setRecipient] = useState(to);
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [source, setSource] = useState<string | null>(null);
  const [resumeMode, setResumeMode] = useState<ResumeMode>("current");
  const [alreadySent, setAlreadySent] = useState<string | null>(null);
  const [write, { isLoading: writing }] = useWriteOutreachMessageMutation();
  const [send, { isLoading: sending }] = useSendOutreachEmailMutation();
  const { data: tailored } = useGetTailoredResumeQuery({ referenceUrl: job.referenceUrl }, { skip: !job.referenceUrl });
  const tailoredResume = tailored?.tailoredResume ?? null;
  const started = useRef(false);

  const draft = async (currentDraft?: string) => {
    try {
      const res = await write({
        kind: "email",
        title: job.title,
        company: job.company,
        description: job.description || "",
        recruiter: { name: recruiterName || "", title: recruiterTitle || "" },
        currentDraft,
      }).unwrap();
      setSubject(res.subject || `${job.title} at ${job.company}`);
      setBody(res.body || "");
      setSource(res.source);
    } catch (err) {
      toast.error(errorText(err, "Could not write a draft. You can still write the email yourself."));
      if (!subject) setSubject(`${job.title} at ${job.company}`);
    }
  };

  // one AI draft when the dialog opens (a ref, so React's dev double-mount doesn't write two)
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void draft();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !sending && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, sending]);

  const doSend = async (force = false) => {
    if (!recipient.trim() || !body.trim()) return;
    try {
      const res = await send({
        jobTitle: job.title,
        company: job.company,
        contactEmail: recipient.trim(),
        subject: subject.trim(),
        emailBody: body,
        referenceUrl: job.referenceUrl,
        resumeMode,
        tailoredResumePublicId: resumeMode === "tailored" ? tailoredResume?.publicId : undefined,
        forceSend: force,
      }).unwrap();
      toast.success(`Email sent to ${recipient.trim()}${res.attachmentName ? ` with ${res.attachmentName}` : ""}`);
      onSent();
    } catch (err) {
      const e = err as { data?: { alreadySent?: boolean; error?: string } };
      if (e?.data?.alreadySent) {
        setAlreadySent(e.data.error || "You already emailed this person for this job.");
        return;
      }
      toast.error(errorText(err, "Email not sent."));
    }
  };

  const unverified = emailLabel && emailLabel !== "verified";
  const dialog = (
    <div className="fixed inset-0 z-[60] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={(e) => { e.stopPropagation(); if (!sending) onClose(); }}>
      <div role="dialog" aria-modal="true" aria-label="Write email"
        className="w-full max-w-2xl max-h-[90vh] overflow-y-auto bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-3 shadow-2xl"
        onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start gap-3">
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-white">Email {recruiterName || "the recruiter"}</h3>
            <p className="text-xs text-slate-400 truncate">{job.title} · {job.company}</p>
          </div>
          <button onClick={onClose} disabled={sending} aria-label="Close" className="ml-auto p-1.5 text-slate-500 hover:text-slate-200 cursor-pointer">
            <X size={16} />
          </button>
        </div>

        {unverified && (
          <p className="flex items-start gap-1.5 text-[11px] text-amber-300">
            <AlertTriangle size={13} className="shrink-0 mt-0.5" />
            This address is {emailLabel}, not verified. It may bounce, and bounces hurt your sender reputation.
          </p>
        )}

        <label className="block space-y-1">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">To</span>
          <input className={inputCls} type="email" value={recipient} onChange={(e) => setRecipient(e.target.value)} />
        </label>
        <label className="block space-y-1">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Subject</span>
          <input className={inputCls} value={subject} onChange={(e) => setSubject(e.target.value)} placeholder={writing ? "Writing…" : ""} />
        </label>
        <label className="block space-y-1">
          <span className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-slate-400">
            Message
            {source && <span className="normal-case font-normal text-slate-500">· drafted by {source === "template" ? "your template" : "AI"}</span>}
          </span>
          {writing && !body ? (
            <div className="flex items-center gap-2 h-48 justify-center text-xs text-slate-400 border border-slate-800 rounded-lg">
              <Loader2 size={14} className="animate-spin" /> Writing a draft from your resume and this job…
            </div>
          ) : (
            <textarea rows={11} className={`${inputCls} text-xs leading-relaxed`} value={body} onChange={(e) => setBody(e.target.value)} />
          )}
        </label>

        <div className="flex flex-wrap items-center gap-3">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Resume</span>
          {([["current", "My resume"], ["tailored", "Tailored for this job"], ["none", "No attachment"]] as [ResumeMode, string][]).map(([mode, text]) => (
            <label key={mode} className={`flex items-center gap-1.5 text-xs cursor-pointer ${mode === "tailored" && !tailoredResume ? "text-slate-600" : "text-slate-300"}`}
              title={mode === "tailored" && !tailoredResume ? "Generate a tailored resume for this job in JD Automation first" : undefined}>
              <input type="radio" name="resume" checked={resumeMode === mode} disabled={mode === "tailored" && !tailoredResume}
                onChange={() => setResumeMode(mode)} />
              {text}
            </label>
          ))}
        </div>

        {alreadySent && (
          <div className="flex flex-wrap items-center gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 p-2.5 text-xs text-amber-200">
            <span className="flex-1 min-w-0">{alreadySent}</span>
            <button onClick={() => doSend(true)} disabled={sending}
              className="px-2.5 py-1 rounded-md bg-amber-600 hover:bg-amber-500 text-white font-bold cursor-pointer disabled:opacity-50">
              Send anyway
            </button>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2 pt-1">
          <button onClick={() => doSend(false)} disabled={sending || writing || !body.trim() || !recipient.trim()}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold disabled:opacity-50 cursor-pointer">
            {sending ? <Loader2 size={13} className="animate-spin" /> : <Send size={13} />} Send email
          </button>
          <button onClick={() => draft(body)} disabled={writing || sending}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-bold disabled:opacity-50 cursor-pointer">
            {writing ? <Loader2 size={13} className="animate-spin" /> : <RefreshCw size={13} />} New draft
          </button>
          <span className="ml-auto text-[11px] text-slate-500">Sent from your own mailbox (Profile → Email settings)</span>
        </div>
      </div>
    </div>
  );
  // the job card is clickable and clips overflow: render above everything
  return typeof document === "undefined" ? null : createPortal(dialog, document.body);
}
