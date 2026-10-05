"use client";

import { useEffect, useState } from "react";
import { UserSearch, Copy, Check, ChevronDown, ChevronUp, Loader2, ExternalLink } from "lucide-react";
import {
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
  unverifiable: { text: "Unverifiable", cls: "bg-orange-500/10 text-orange-300 border-orange-500/30", caption: "This company's server accepts any address, so it can't be confirmed" },
  invalid: { text: "Invalid", cls: "bg-rose-500/10 text-rose-300 border-rose-500/30", caption: "Mail server rejected this address" },
};

const PASSES: Record<FinderPass, string> = {
  job_post: "From the job post",
  database: "From your contacts",
  ai: "AI pick",
  background: "Web search",
};

const POLL_MS = 3000;
const POLL_MAX_MS = 60000;

function ResultPanel({ r }: { r: FinderResult }) {
  const [copied, setCopied] = useState(false);
  const [showEvidence, setShowEvidence] = useState(false);

  if (!r.found || !r.contact) {
    return (
      <div className="text-xs text-slate-400">
        <p className="font-semibold text-slate-300">No recruiter found yet</p>
        {r.reason && <p className="mt-0.5">{r.reason}</p>}
      </div>
    );
  }

  const c = r.contact;
  const label = r.emailLabel ? LABELS[r.emailLabel] : null;
  const evidence = r.evidence ?? [];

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
    <div className="space-y-1.5 text-xs">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
        <span className="font-semibold text-slate-100">{c.name || "Unknown name"}</span>
        {c.title && <span className="text-slate-400">{c.title}</span>}
        {c.linkedinUrl && (
          <a href={c.linkedinUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-0.5 text-sky-400 hover:text-sky-300">
            LinkedIn <ExternalLink size={10} />
          </a>
        )}
      </div>

      {c.email ? (
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono text-slate-200 break-all">{c.email}</span>
          {label && (
            <span title={label.caption} className={`px-1.5 py-0.5 rounded-md border text-[10px] font-semibold ${label.cls}`}>
              {label.text}
            </span>
          )}
          <button type="button" onClick={copy} title="Copy email" className="p-1 rounded-md bg-slate-900 border border-slate-800 text-slate-400 hover:text-slate-200 cursor-pointer">
            {copied ? <Check size={12} className="text-emerald-400" /> : <Copy size={12} />}
          </button>
        </div>
      ) : (
        <p className="text-slate-500">No email address yet</p>
      )}
      {label && <p className="text-[10px] text-slate-500">{label.caption}</p>}
      {r.reason && <p className="text-slate-400">{r.reason}</p>}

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
        {r.pass ? PASSES[r.pass] : "Unknown source"}
        {typeof r.timingsMs?.total === "number" ? ` · ${Math.round(r.timingsMs.total)} ms` : ""}
      </p>
    </div>
  );
}

export default function RecruiterFinder({ jobRef }: { jobRef: string }) {
  const [find, { data, error, isLoading, reset }] = useFindRecruiterMutation();
  const [open, setOpen] = useState(false);
  const [timedOut, setTimedOut] = useState(false);
  const [settledTaskId, setSettledTaskId] = useState<string | null>(null);

  const taskId =
    data?.background && ["queued", "running"].includes(data.background.state) ? data.background.taskId : null;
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
  } else if (error) {
    const msg = (error as { data?: { error?: string } })?.data?.error || "Recruiter lookup failed. Try again.";
    body = <p className="text-xs text-rose-300">{msg}</p>;
  } else if (data) {
    const bg = data.background?.state;
    if (task?.state === "done" && task.result) {
      body = <ResultPanel r={task.result} />;
    } else if (task?.state === "failed") {
      body = (
        <div className="space-y-1">
          <p className="text-xs text-rose-300">Background check failed{task.error ? `: ${task.error}` : "."}</p>
          <ResultPanel r={data} />
        </div>
      );
    } else if (bg === "queued" || bg === "running") {
      body = (
        <div className="space-y-1.5">
          <p className="flex items-center gap-1.5 text-xs text-amber-300">
            {!timedOut && <Loader2 size={12} className="animate-spin" />}
            {timedOut ? "Still checking in the background. Try again in a minute." : "Still checking…"}
          </p>
          <ResultPanel r={data} />
        </div>
      );
    } else {
      body = <ResultPanel r={data} />;
    }
  }

  return (
    <div className="w-full" onClick={(e) => e.stopPropagation()}>
      <button
        type="button"
        onClick={run}
        disabled={isLoading}
        className="px-3 py-1.5 rounded-xl bg-slate-950 hover:bg-slate-900 text-slate-300 border border-slate-800 font-semibold text-xs inline-flex items-center gap-1.5 transition-all active:scale-95 cursor-pointer disabled:opacity-60"
        title="Find the recruiter and email for this job"
      >
        <UserSearch size={13} />
        Find recruiter
      </button>
      {open && body && <div className="mt-2 p-2.5 rounded-xl bg-slate-950/70 border border-slate-800">{body}</div>}
    </div>
  );
}
