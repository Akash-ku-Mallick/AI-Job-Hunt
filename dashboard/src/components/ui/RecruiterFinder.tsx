"use client";

import { useEffect, useState } from "react";
import { UserSearch, Copy, Check, ChevronDown, ChevronUp, Loader2, ExternalLink, MailCheck, MailPlus, Send, X } from "lucide-react";
import EmailComposer, { type ComposerJob } from "@/components/ui/EmailComposer";
import {
  useAddRecruiterEmailMutation,
  useCheckEmailMutation,
  useFindRecruiterMutation,
  useGetFinderTaskQuery,
  type EmailLabel,
  type FinderPass,
  type FinderResult,
} from "@/lib/store/api/hrFinderApi";

const LABELS: Record<EmailLabel, { text: string; cls: string; caption: string }> = {
  verified: { text: "Verified", cls: "bg-emerald-500/10 text-emerald-300 border-emerald-500/30", caption: "Mail server confirmed this address" },
  likely: { text: "Likely", cls: "bg-amber-500/10 text-amber-300 border-amber-500/30", caption: "Built from this company's usual email format" },
  untested: { text: "Untested", cls: "bg-slate-500/10 text-slate-300 border-slate-500/30", caption: "Found but not checked yet" },
  unverifiable: { text: "Unverifiable", cls: "bg-orange-500/10 text-orange-300 border-orange-500/30", caption: "Couldn't be confirmed: the server accepts any address or refused the check" },
  invalid: { text: "Invalid", cls: "bg-rose-500/10 text-rose-300 border-rose-500/30", caption: "Mail server rejected this address" },
};

const PASSES: Record<FinderPass, string> = {
  job_post: "From the job post",
  database: "From your contacts",
  ai: "AI pick",
  background: "Web search",
  manual: "Added by you",
};

/** savedAt is naive UTC from Python (no zone suffix). */
function formatSaved(value: string) {
  const d = new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(value) ? value : `${value}Z`);
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
}

const POLL_MS = 3000;
const POLL_MAX_MS = 60000;

function ResultPanel({ r, jobRef, job }: { r: FinderResult; jobRef: string; job: ComposerJob }) {
  const [copied, setCopied] = useState(false);
  const [showEvidence, setShowEvidence] = useState(false);
  const [checkEmail, { data: checked, isLoading: checking, error: checkError }] = useCheckEmailMutation();
  const [composing, setComposing] = useState(false);
  const [sentTo, setSentTo] = useState<string | null>(null);

  if (!r.found || !r.contact) {
    return (
      <div className="text-xs text-slate-400">
        <p className="font-semibold text-slate-300">No recruiter found yet</p>
        {r.reason && <p className="mt-0.5">{r.reason}</p>}
      </div>
    );
  }

  const c = r.contact;
  const delivery = c.delivery || r.delivery;
  // a deliverability check of this address replaces the finder's label and reason
  const check = checked && checked.email === c.email?.toLowerCase() ? checked : null;
  const shownLabel = check ? check.label : r.emailLabel;
  const label = shownLabel ? LABELS[shownLabel] : null;
  const evidence = [...(check?.evidence ?? []), ...(r.evidence ?? [])];
  // without Verifalia a second click would only repeat our own (often blocked) SMTP probe
  const noVerifalia = Boolean(check && check.provider === "smtp" && !check.verifalia.configured);
  const runCheck = (force = false) => {
    if (c.email) checkEmail({ email: c.email, contactId: c.contactId, jobRef, force }).catch(() => {});
  };

  const copy = async () => {
    if (!c.email) return;
    try {
      await navigator.clipboard.writeText(c.email);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // clipboard unavailable
    }
  };

  return (
    <div className="space-y-1.5 text-xs min-w-0">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 min-w-0">
        <span className="font-semibold text-slate-100 basis-full truncate">{c.name || "Unknown name"}</span>
        {c.title && <span className="text-slate-400 basis-full line-clamp-2" title={c.title}>{c.title}</span>}
        {c.linkedinUrl && (
          <a href={c.linkedinUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-0.5 text-sky-400 hover:text-sky-300">
            LinkedIn <ExternalLink size={10} />
          </a>
        )}
      </div>

      {c.email ? (
        <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1">
          <span className="font-mono text-slate-200 break-all basis-full">{c.email}</span>
          {label && (
            <span title={label.caption} className={`px-1.5 py-0.5 rounded-md border text-[10px] font-semibold ${label.cls}`}>
              {label.text}
            </span>
          )}
          {delivery?.category === "undeliverable" && (
            <span title={delivery.diagnostic || "Mailbox does not exist (5.1.1)"} className="px-1.5 py-0.5 rounded-md border text-[10px] font-semibold bg-rose-500/10 text-rose-300 border-rose-500/30">
              Mailbox Not Found (5.1.1)
            </span>
          )}
          {delivery?.category === "policy_blocked" && (
            <span title={delivery.diagnostic || "Tenant blocks external email (5.7.1)"} className="px-1.5 py-0.5 rounded-md border text-[10px] font-semibold bg-amber-500/10 text-amber-300 border-amber-500/30">
              Tenant Policy Block (5.7.1)
            </span>
          )}
          {delivery?.category === "sender_blocked" && (
            <span title={delivery.diagnostic || "Sender reputation block (5.7.x)"} className="px-1.5 py-0.5 rounded-md border text-[10px] font-semibold bg-orange-500/10 text-orange-300 border-orange-500/30">
              Sender Block (5.7.x)
            </span>
          )}
          <button type="button" onClick={copy} title="Copy email" aria-label="Copy email" className="p-2 sm:p-1 rounded-md bg-slate-900 border border-slate-800 text-slate-400 hover:text-slate-200 cursor-pointer">
            {copied ? <Check size={12} className="text-emerald-400" /> : <Copy size={12} />}
          </button>
          {(shownLabel !== "verified" || check) && !noVerifalia && (
            <button
              type="button"
              onClick={() => runCheck(Boolean(check?.cached))}
              disabled={checking}
              title={check?.cached ? "Answer was cached: check again (uses 1 Verifalia credit)" : "Check if this mailbox really exists (Verifalia, 1 credit; free plan has 25 a day)"}
              className="inline-flex items-center gap-1 px-2 py-2 sm:px-1.5 sm:py-0.5 rounded-md bg-slate-900 border border-slate-800 text-[11px] sm:text-[10px] font-semibold text-slate-300 hover:text-white disabled:opacity-60 cursor-pointer"
            >
              {checking ? <Loader2 size={11} className="animate-spin" /> : <MailCheck size={11} />}
              {check ? "Check again" : "Check deliverability"}
            </button>
          )}
        </div>
      ) : (
        <p className="text-slate-500">No email address yet</p>
      )}
      {label && <p className="text-[10px] text-slate-500 line-clamp-2" title={label.caption}>{label.caption}</p>}
      {check ? (
        <p className={`line-clamp-2 ${check.label === "invalid" ? "text-rose-300" : check.label === "verified" ? "text-emerald-300" : "text-slate-400"}`} title={check.reason}>
          {check.reason}
          <span className="text-[10px] text-slate-500">
            {" "}· {check.provider === "verifalia" ? `Verifalia${check.cached ? " (cached)" : ""}` : "our SMTP check"}
            {check.verifalia.configured ? ` · ${check.verifalia.usedToday}/${check.verifalia.dailyCap} checks today` : ""}
          </span>
        </p>
      ) : (
        r.reason && <p className="text-slate-400 line-clamp-2" title={r.reason}>{r.reason}</p>
      )}
      {noVerifalia && (
        <p className="text-[11px] text-amber-300 line-clamp-2" title="Add VERIFALIA_USERNAME and VERIFALIA_PASSWORD to .env to check the mailbox from Verifalia's servers.">
          Only our own check ran, and many mail servers (Zoho, Microsoft 365, Mimecast) refuse it from a home connection.
          Add VERIFALIA_USERNAME and VERIFALIA_PASSWORD to .env to check the mailbox from Verifalia&apos;s servers.
        </p>
      )}
      {delivery?.category === "policy_blocked" && (
        <div className="p-2 rounded-md bg-amber-950/40 border border-amber-800/40 text-[11px] text-amber-200">
          <p className="font-semibold">Recipient tenant blocks external cold email (5.7.1)</p>
          <p className="mt-0.5 text-[10px] text-amber-300/80">
            The recruiter address is genuine, but their organization refuses direct external emails.
            {c.linkedinUrl ? (
              <a href={c.linkedinUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-bold underline ml-1 text-sky-300 hover:text-sky-200">
                Reach out on LinkedIn instead &rarr;
              </a>
            ) : (
              " Consider reaching out via LinkedIn DM."
            )}
          </p>
        </div>
      )}
      {r.warnings && r.warnings.length > 0 && (
        <div className="space-y-0.5">
          {r.warnings.map((w, i) => (
            <p key={i} className="text-[10px] text-amber-400/90 font-medium">⚠️ {w}</p>
          ))}
        </div>
      )}
      {c.email && shownLabel !== "invalid" && delivery?.category !== "undeliverable" && (
        <div className="flex flex-wrap items-center gap-2 pt-0.5">
          <button type="button" onClick={() => setComposing(true)}
            className="inline-flex items-center justify-center gap-1.5 w-full px-2.5 py-2.5 sm:py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-[11px] font-bold cursor-pointer"
            title="Write and send an email to this recruiter from your own mailbox">
            <Send size={11} /> {sentTo ? "Email again" : "Write email"}
          </button>
          {sentTo && <span className="text-[11px] text-emerald-300">Sent to {sentTo}</span>}
        </div>
      )}
      {composing && c.email && (
        <EmailComposer
          job={job}
          to={c.email}
          recruiterName={c.name}
          recruiterTitle={c.title}
          emailLabel={shownLabel}
          onClose={() => setComposing(false)}
          onSent={() => { setSentTo(c.email); setComposing(false); }}
        />
      )}
      {checkError && (
        <p className="text-[11px] text-rose-300">{(checkError as { data?: { error?: string } })?.data?.error || "Check failed."}</p>
      )}

      {evidence.length > 0 && (
        <div>
          <button type="button" onClick={() => setShowEvidence((v) => !v)} className="inline-flex items-center gap-1 text-[10px] text-slate-500 hover:text-slate-300 cursor-pointer">
            Evidence ({evidence.length}) {showEvidence ? <ChevronUp size={11} /> : <ChevronDown size={11} />}
          </button>
          {showEvidence && (
            <ul className="mt-1 list-disc pl-4 space-y-0.5 text-[11px] text-slate-400">
              {evidence.map((e, i) => (
                <li key={i}>{e}</li>
              ))}
            </ul>
          )}
        </div>
      )}

      <p className="text-[10px] text-slate-600">
        {r.pass ? PASSES[r.pass] ?? r.pass : "Unknown source"}
        {r.savedAt
          ? ` · saved ${formatSaved(r.savedAt)}`
          : typeof r.timingsMs?.total === "number" ? ` · ${Math.round(r.timingsMs.total)} ms` : ""}
      </p>
    </div>
  );
}

const inputCls =
  "w-full bg-slate-950 border border-slate-800 rounded-lg px-2 py-1.5 text-xs text-slate-100 placeholder-slate-600 focus:outline-none focus:border-indigo-500/60";
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/** "Add email": a recruiter address typed in by hand. It is checked, stored and becomes this job's result. */
function AddEmailForm({ jobRef, onAdded, onCancel }: { jobRef: string; onAdded: (r: FinderResult) => void; onCancel: () => void }) {
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [title, setTitle] = useState("");
  const [check, setCheck] = useState(true);
  const [add, { isLoading, error }] = useAddRecruiterEmailMutation();
  const valid = EMAIL_RE.test(email.trim());

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!valid || isLoading) return;
    try {
      const res = await add({ jobRef, email: email.trim(), name, title, check }).unwrap();
      onAdded(res.result);
    } catch {
      // error rendered below
    }
  };

  return (
    <form onSubmit={submit} className="mt-2 p-2.5 rounded-xl bg-slate-950/70 border border-slate-800 space-y-1.5">
      <div className="flex items-center">
        <p className="text-xs font-semibold text-slate-200">Add a recruiter email</p>
        <button type="button" onClick={onCancel} aria-label="Cancel" className="ml-auto p-2 -m-2 sm:p-0 sm:m-0 text-slate-500 hover:text-slate-200 cursor-pointer">
          <X size={13} />
        </button>
      </div>
      <input autoFocus className={inputCls} type="email" placeholder="name@company.com" value={email}
        onChange={(e) => setEmail(e.target.value)} aria-label="Email" />
      <div className="grid grid-cols-2 gap-1.5">
        <input className={inputCls} placeholder="Name (optional)" value={name} onChange={(e) => setName(e.target.value)} aria-label="Name" />
        <input className={inputCls} placeholder="Title (optional)" value={title} onChange={(e) => setTitle(e.target.value)} aria-label="Title" />
      </div>
      <label className="flex items-center gap-1.5 text-[11px] text-slate-400 cursor-pointer">
        <input type="checkbox" checked={check} onChange={(e) => setCheck(e.target.checked)} />
        Check deliverability now (Verifalia uses 1 credit; cached answers are free)
      </label>
      {error && (
        <p className="text-[11px] text-rose-300">{(error as { data?: { error?: string } })?.data?.error || "Could not add the email."}</p>
      )}
      <button type="submit" disabled={!valid || isLoading}
        className="px-3 py-2.5 sm:py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white font-semibold text-xs inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer">
        {isLoading ? <Loader2 size={12} className="animate-spin" /> : <MailPlus size={12} />} Save email
      </button>
    </form>
  );
}

export default function RecruiterFinder({ jobRef, saved = null, job }: {
  jobRef: string;
  saved?: FinderResult | null;
  /** what the email composer writes about */
  job?: { title?: string; company?: string; description?: string };
}) {
  const composerJob: ComposerJob = {
    title: job?.title || "the open role", company: job?.company || "", description: job?.description || "", referenceUrl: jobRef,
  };
  const [find, { data, error, isLoading, reset }] = useFindRecruiterMutation();
  // the result saved on the job is shown at once: no new lookup or credit is needed to see it again
  const [open, setOpen] = useState(Boolean(saved));
  const [adding, setAdding] = useState(false);
  const [added, setAdded] = useState<FinderResult | null>(null);
  const [timedOut, setTimedOut] = useState(false);
  const [settledTaskId, setSettledTaskId] = useState<string | null>(null);

  // newest first: an email added by hand, then this session's lookup, then the copy saved on the job
  const current = added ?? data ?? (isLoading ? null : saved);
  const taskId =
    current?.background && ["queued", "running"].includes(current.background.state) ? current.background.taskId : null;
  // currentData: only this task's answer, never the previous run's.
  const { currentData: task } = useGetFinderTaskQuery(taskId ?? "", {
    skip: !taskId || timedOut,
    // A finished task never changes: stop polling. The query stays subscribed, so its result stays on screen.
    pollingInterval: taskId && taskId === settledTaskId ? 0 : POLL_MS,
  });
  const taskSettled = task?.state === "done" || task?.state === "failed";
  if (taskId && taskSettled && settledTaskId !== taskId) setSettledTaskId(taskId);

  // Stop polling after 60 s.
  useEffect(() => {
    if (!taskId || taskSettled) return;
    const t = setTimeout(() => setTimedOut(true), POLL_MAX_MS);
    return () => clearTimeout(t);
  }, [taskId, taskSettled]);

  const run = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (isLoading) return;
    setOpen(true);
    setAdding(false);
    setAdded(null);
    setTimedOut(false);
    reset();
    try {
      await find({ jobRef }).unwrap();
    } catch {
      // error state rendered below
    }
  };

  let body: React.ReactNode = null;
  if (isLoading) {
    body = (
      <p className="flex items-center gap-1.5 text-xs text-slate-400">
        <Loader2 size={12} className="animate-spin" /> Looking for a recruiter…
      </p>
    );
  } else if (error && !added) {
    const msg = (error as { data?: { error?: string } })?.data?.error || "Recruiter lookup failed. Try again.";
    body = <p className="text-xs text-rose-300">{msg}</p>;
  } else if (current) {
    const bg = current.background?.state;
    if (task?.state === "done" && task.result) {
      body = <ResultPanel key={`task:${task.result.contact?.email ?? ""}`} r={task.result} jobRef={jobRef} job={composerJob} />;
    } else if (task?.state === "failed") {
      body = (
        <div className="space-y-1">
          <p className="text-xs text-rose-300">Background check failed{task.error ? `: ${task.error}` : "."}</p>
          <ResultPanel r={current} jobRef={jobRef} job={composerJob} />
        </div>
      );
    } else if (bg === "queued" || bg === "running") {
      body = (
        <div className="space-y-1.5">
          <p className="flex items-center gap-1.5 text-xs text-amber-300">
            {!timedOut && <Loader2 size={12} className="animate-spin" />}
            {timedOut ? "Still checking in the background. Try again in a minute." : "Still checking…"}
          </p>
          <ResultPanel r={current} jobRef={jobRef} job={composerJob} />
        </div>
      );
    } else {
      body = <ResultPanel key={`${current.pass}:${current.contact?.email ?? ""}`} r={current} jobRef={jobRef} job={composerJob} />;
    }
  }

  const btn =
    "px-2 py-2.5 sm:py-1.5 min-w-0 rounded-xl bg-slate-950 hover:bg-slate-900 text-slate-300 border border-slate-800 font-semibold text-xs inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-all active:scale-95 cursor-pointer disabled:opacity-60";
  return (
    <div className="w-full min-w-0" onClick={(e) => e.stopPropagation()}>
      <div className="grid grid-cols-2 gap-1.5">
        <button
          type="button"
          onClick={run}
          disabled={isLoading}
          className={btn}
          title={current
            ? "Look again (stored contacts and earlier checks are reused: no credit for an address already checked)"
            : "Find the recruiter and email for this job"}
        >
          <UserSearch size={13} />
          {current ? "Find again" : "Find recruiter"}
        </button>
        <button type="button" onClick={() => setAdding((v) => !v)} className={btn} title="Type in a recruiter email you found yourself">
          <MailPlus size={13} />
          Add email
        </button>
      </div>
      {adding && (
        <AddEmailForm
          jobRef={jobRef}
          onCancel={() => setAdding(false)}
          onAdded={(r) => {
            setAdded(r);
            setAdding(false);
            setOpen(true);
            setTimedOut(false);
          }}
        />
      )}
      {open && body && <div className="mt-2 p-2 rounded-xl bg-slate-950/70 border border-slate-800 min-w-0">{body}</div>}
    </div>
  );
}
