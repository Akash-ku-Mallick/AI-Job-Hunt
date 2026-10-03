"use client";

import { ListChecks } from "lucide-react";
import type { AutomationRun, AutomationRunItem } from "@/lib/store/api/automationApi";

const SENT = new Set(["auto_sent", "would_auto_send"]);
const WAITING = new Set(["queued_pending_approval", "queued_pending_email", "would_queue"]);

function ItemRow({ item, label }: { item: AutomationRunItem; label?: string }) {
  return (
    <li className="rounded-2xl bg-slate-950/60 border border-slate-800 p-3 min-w-0">
      <div className="flex items-start justify-between gap-2">
        <p className="text-sm font-semibold text-slate-100 break-words min-w-0">
          {item.title || "Untitled"}
          {item.company && <span className="text-slate-400 font-normal"> @ {item.company}</span>}
        </p>
        <div className="flex items-center gap-1.5 shrink-0">
          {label && (
            <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-full border bg-amber-500/10 text-amber-300 border-amber-500/30">
              {label}
            </span>
          )}
          {item.score != null && (
            <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-full border bg-indigo-500/10 text-indigo-300 border-indigo-500/30">
              {Math.round(item.score)}
            </span>
          )}
        </div>
      </div>
      <p className="mt-1 text-xs text-slate-400 break-all">
        {item.contactEmail ? (
          <>
            {item.contactEmail}
            {item.emailVerified && <span className="text-emerald-300"> · verified</span>}
          </>
        ) : (
          <span className="text-slate-500">no email found</span>
        )}
      </p>
      {item.reason && <p className="mt-1 text-xs text-slate-500 break-words">{item.reason}</p>}
    </li>
  );
}

function Group({
  title,
  items,
  labelFor,
}: {
  title: string;
  items: AutomationRunItem[];
  labelFor?: (i: AutomationRunItem) => string | undefined;
}) {
  return (
    <div className="space-y-2 min-w-0">
      <h3 className="text-[11px] uppercase tracking-wider text-slate-500 font-bold">
        {title} <span className="text-slate-400">({items.length})</span>
      </h3>
      {items.length === 0 ? (
        <p className="text-xs text-slate-500">Nothing here.</p>
      ) : (
        <ul className="space-y-2">
          {items.map((it, idx) => (
            <ItemRow key={`${it.jobRef}-${idx}`} item={it} label={labelFor?.(it)} />
          ))}
        </ul>
      )}
    </div>
  );
}

export default function LastRunResults({ run }: { run: AutomationRun | null | undefined }) {
  const items = run?.items ?? [];
  if (items.length === 0) return null;

  const sent = items.filter((i) => SENT.has(i.outcome));
  const waiting = items.filter((i) => WAITING.has(i.outcome));
  const other = items.filter((i) => !SENT.has(i.outcome) && !WAITING.has(i.outcome));

  return (
    <section className="bg-slate-900/80 border border-slate-800/80 rounded-3xl p-5 sm:p-6 shadow-xl space-y-5">
      <div className="flex items-center gap-3">
        <div className="w-10 h-10 rounded-2xl bg-violet-500/10 border border-violet-500/20 text-violet-400 flex items-center justify-center">
          <ListChecks className="w-5 h-5" />
        </div>
        <h2 className="text-lg font-bold text-white tracking-tight">Last run results</h2>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <Group
          title="Sent automatically"
          items={sent}
          labelFor={(i) => (i.outcome === "would_auto_send" ? "Would send" : undefined)}
        />
        <Group
          title="Waiting for you"
          items={waiting}
          labelFor={(i) => (i.outcome === "would_queue" ? "Would queue" : undefined)}
        />
      </div>

      {other.length > 0 && (
        <details>
          <summary className="cursor-pointer text-xs font-bold text-slate-400 hover:text-slate-200 select-none">
            Skipped / errors ({other.length})
          </summary>
          <ul className="mt-3 space-y-2">
            {other.map((it, idx) => (
              <ItemRow key={`${it.jobRef}-${idx}`} item={it} label={it.outcome === "error" ? "Error" : undefined} />
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}
