"use client";

import React from "react";
import type { StylesConfig } from "react-select";
import DarkSelect, { DarkSelectOption } from "@/components/ui/DarkSelect";
import type { EnrollmentState, ReplyLabel } from "@/lib/store/api/campaignsApi";

export { formatDateTime, formatRelative, getErrorMessage } from "../../../automation/components/format";

export function Card({ title, icon: Icon, actions, children, className = "" }: {
  title?: React.ReactNode;
  icon?: React.ComponentType<{ className?: string }>;
  actions?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section className={`bg-slate-900/80 border border-slate-800/80 rounded-2xl p-4 sm:p-5 shadow-xl ${className}`}>
      {(title || actions) && (
        <div className="flex items-center gap-3 mb-4">
          {Icon && (
            <div className="w-8 h-8 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 flex items-center justify-center shrink-0">
              <Icon className="w-4 h-4" />
            </div>
          )}
          {title && <h2 className="text-sm font-bold text-white tracking-tight">{title}</h2>}
          {actions && <div className="ml-auto flex flex-wrap items-center gap-2">{actions}</div>}
        </div>
      )}
      {children}
    </section>
  );
}

type BtnTone = "primary" | "ghost" | "danger" | "subtle";
const TONES: Record<BtnTone, string> = {
  primary: "bg-emerald-600 hover:bg-emerald-500 text-white border-emerald-500/50",
  ghost: "bg-slate-800 hover:bg-slate-700 text-slate-200 border-slate-700",
  subtle: "bg-slate-950 hover:bg-slate-800 text-slate-300 border-slate-800",
  danger: "bg-rose-600/15 hover:bg-rose-600/25 text-rose-300 border-rose-500/40",
};

export function Btn({ tone = "ghost", className = "", children, ...rest }: React.ButtonHTMLAttributes<HTMLButtonElement> & { tone?: BtnTone }) {
  return (
    <button
      {...rest}
      className={`inline-flex items-center justify-center gap-1.5 px-3 py-2.5 sm:py-1.5 rounded-lg text-xs font-bold border transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${TONES[tone]} ${className}`}
    >
      {children}
    </button>
  );
}

export const inputCls =
  "w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-sm text-slate-100 placeholder-slate-600 focus:outline-none focus:border-emerald-500/60";

// Match inputCls: rounded-lg, text-sm, ~38px tall
const SELECT_STYLES: StylesConfig<DarkSelectOption, false> = {
  control: (base) => ({ ...base, minHeight: "38px", borderRadius: "0.5rem", fontSize: "0.875rem" }),
  singleValue: (base) => ({ ...base, fontSize: "0.875rem", fontWeight: 400 }),
  placeholder: (base) => ({ ...base, fontSize: "0.875rem" }),
  input: (base) => ({ ...base, fontSize: "0.875rem" }),
  option: (base) => ({ ...base, fontSize: "0.8125rem" }),
};

/** Dropdown styled to sit next to inputCls fields. Options are [value, label] pairs. */
export function SelectInput<T extends string>({ value, onChange, options, searchable, disabled }: {
  value: T;
  onChange: (value: T) => void;
  options: [T, string][];
  searchable?: boolean;
  disabled?: boolean;
}) {
  return (
    <DarkSelect<DarkSelectOption>
      accentColor="emerald"
      compact
      styles={SELECT_STYLES}
      options={options.map(([v, label]): DarkSelectOption => ({ value: v, label }))}
      value={value}
      onChange={(v) => onChange(v as T)}
      isSearchable={searchable}
      isDisabled={disabled}
    />
  );
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="block space-y-1">
      <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">{label}</span>
      {children}
      {hint && <span className="block text-[11px] text-slate-500">{hint}</span>}
    </label>
  );
}

const STATE_STYLE: Record<EnrollmentState, [string, string]> = {
  scheduled: ["Scheduled", "bg-sky-500/10 text-sky-300 border-sky-500/30"],
  awaiting_approval: ["Needs review", "bg-amber-500/10 text-amber-300 border-amber-500/30"],
  sending: ["Sending", "bg-indigo-500/10 text-indigo-300 border-indigo-500/30"],
  paused_ooo: ["Out of office", "bg-slate-700/40 text-slate-300 border-slate-600"],
  replied: ["Replied", "bg-emerald-500/15 text-emerald-300 border-emerald-500/40"],
  completed: ["No reply", "bg-slate-800 text-slate-400 border-slate-700"],
  bounced: ["Bounced", "bg-rose-500/10 text-rose-300 border-rose-500/30"],
  unsubscribed: ["Opted out", "bg-rose-500/10 text-rose-300 border-rose-500/30"],
  stopped: ["Stopped", "bg-slate-800 text-slate-400 border-slate-700"],
  failed: ["Failed", "bg-rose-500/10 text-rose-300 border-rose-500/30"],
};

export function StateBadge({ state }: { state: EnrollmentState }) {
  const [label, cls] = STATE_STYLE[state] || [state, "bg-slate-800 text-slate-300 border-slate-700"];
  return <span className={`inline-flex px-2 py-0.5 rounded-md text-[10px] font-bold border whitespace-nowrap ${cls}`}>{label}</span>;
}

const LABEL_STYLE: Record<string, [string, string]> = {
  interested: ["Interested", "bg-emerald-500/15 text-emerald-300 border-emerald-500/40"],
  referral: ["Referral", "bg-teal-500/15 text-teal-300 border-teal-500/40"],
  question: ["Question", "bg-sky-500/10 text-sky-300 border-sky-500/30"],
  not_now: ["Not now", "bg-amber-500/10 text-amber-300 border-amber-500/30"],
  not_interested: ["Not interested", "bg-slate-800 text-slate-400 border-slate-700"],
  unsubscribe: ["Opted out", "bg-rose-500/10 text-rose-300 border-rose-500/30"],
  ooo: ["Out of office", "bg-slate-800 text-slate-300 border-slate-700"],
  bounce: ["Bounce", "bg-rose-500/10 text-rose-300 border-rose-500/30"],
  other: ["Reply", "bg-indigo-500/10 text-indigo-300 border-indigo-500/30"],
};

export function LabelBadge({ label }: { label?: ReplyLabel | string | null }) {
  if (!label) return null;
  const [text, cls] = LABEL_STYLE[label] || [label, "bg-slate-800 text-slate-300 border-slate-700"];
  return <span className={`inline-flex px-2 py-0.5 rounded-md text-[10px] font-bold border whitespace-nowrap ${cls}`}>{text}</span>;
}

const EMAIL_STYLE: Record<string, string> = {
  verified: "text-emerald-300",
  likely: "text-sky-300",
  untested: "text-slate-400",
  unverifiable: "text-amber-300",
};

export function EmailCell({ email, label }: { email: string | null; label: string | null }) {
  if (!email) return <span className="text-slate-600 text-xs">no email</span>;
  return (
    <span className="block min-w-0">
      <span className="block truncate text-xs text-slate-200">{email}</span>
      <span className={`text-[10px] font-semibold ${EMAIL_STYLE[label || ""] || "text-slate-500"}`}>{label}</span>
    </span>
  );
}

export function Stat({ label, value, sub, tone = "text-white" }: { label: string; value: React.ReactNode; sub?: React.ReactNode; tone?: string }) {
  return (
    <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-3">
      <p className="text-[10px] uppercase tracking-wider font-bold text-slate-500">{label}</p>
      <p className={`text-2xl font-extrabold tabular-nums ${tone}`}>{value}</p>
      {sub && <p className="text-[11px] text-slate-500">{sub}</p>}
    </div>
  );
}

export function Empty({ children }: { children: React.ReactNode }) {
  return <div className="text-center py-10 text-sm text-slate-500 border border-dashed border-slate-800 rounded-2xl">{children}</div>;
}

export function delayText(d: { days: number; hours: number; minutes: number; businessDaysOnly?: boolean }) {
  const parts = [];
  if (d.days) parts.push(`${d.days} ${d.businessDaysOnly ? "business " : ""}day${d.days === 1 ? "" : "s"}`);
  if (d.hours) parts.push(`${d.hours} h`);
  if (d.minutes) parts.push(`${d.minutes} min`);
  return parts.length ? parts.join(" ") : "right away";
}
