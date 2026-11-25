"use client";

import { ArrowDown, ArrowUp, Mail, Plus, Trash2, UserRoundPlus } from "lucide-react";
import type { CampaignStep } from "@/lib/store/api/campaignsApi";
import { DarkSelect } from "@/components/ui/DarkSelect";
import { Btn, delayText, inputCls } from "./ui";

const VARS = ["{firstName}", "{lastName}", "{company}", "{title}", "{role}", "{senderName}"];
const MAX_STEPS = 6;

function newStep(): CampaignStep {
  return {
    stepId: `new-${Math.random().toString(36).slice(2, 10)}`,
    type: "email",
    delay: { days: 3, hours: 0, minutes: 0, businessDaysOnly: true },
    ai: { mode: "ai" },
    template: { subject: "", body: "" },
  };
}

export default function StepsEditor({ steps, onChange, readOnlyCount = 0 }: {
  steps: CampaignStep[];
  onChange: (s: CampaignStep[]) => void;
  /** steps some contacts already passed: they can be edited but not removed or reordered */
  readOnlyCount?: number;
}) {
  const update = (i: number, patch: Partial<CampaignStep>) => onChange(steps.map((s, j) => (j === i ? { ...s, ...patch } : s)));
  const move = (i: number, d: -1 | 1) => {
    const n = [...steps];
    [n[i], n[i + d]] = [n[i + d], n[i]];
    onChange(n);
  };

  return (
    <div className="space-y-3">
      {steps.map((s, i) => {
        const isFirstEmail = i === 0 || steps.slice(0, i).every((x) => x.type !== "email");
        const locked = i < readOnlyCount;
        return (
          <div key={s.stepId} className="relative bg-slate-950/60 border border-slate-800 rounded-xl p-3 space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="w-6 h-6 rounded-full bg-emerald-500/15 text-emerald-300 text-[11px] font-bold flex items-center justify-center">{i + 1}</span>
              <span className="text-xs text-slate-400">
                {i === 0 ? "Sent " : "Then wait "}<span className="text-slate-200 font-semibold">{delayText(s.delay)}</span>
                {i === 0 ? " after a contact is added" : ", if there is no reply"}
              </span>
              <span className="ml-auto flex items-center gap-1">
                <button disabled={i === 0 || locked || i - 1 < readOnlyCount} onClick={() => move(i, -1)} className="p-2 sm:p-1 text-slate-500 hover:text-slate-200 disabled:opacity-30 cursor-pointer" aria-label="Move up"><ArrowUp size={13} /></button>
                <button disabled={i === steps.length - 1 || locked} onClick={() => move(i, 1)} className="p-2 sm:p-1 text-slate-500 hover:text-slate-200 disabled:opacity-30 cursor-pointer" aria-label="Move down"><ArrowDown size={13} /></button>
                <button disabled={steps.length === 1 || locked} onClick={() => onChange(steps.filter((_, j) => j !== i))} className="p-2 sm:p-1 text-slate-500 hover:text-rose-300 disabled:opacity-30 cursor-pointer" aria-label="Remove step"><Trash2 size={13} /></button>
              </span>
            </div>
            <div className="grid grid-cols-2 md:grid-cols-6 gap-2">
              <DarkSelect
                instanceId={`step-type-${s.stepId}`}
                compact
                isDisabled={locked}
                value={s.type}
                onChange={(val) => update(i, { type: val as CampaignStep["type"] })}
                options={[
                  { value: "email", label: "Email" },
                  { value: "linkedin_task", label: "LinkedIn note (task)" },
                ]}
              />
              <DarkSelect
                instanceId={`step-aimode-${s.stepId}`}
                compact
                value={s.ai.mode}
                onChange={(val) => update(i, { ai: { mode: val as "ai" | "template" } })}
                options={[
                  { value: "ai", label: "AI writes it" },
                  { value: "template", label: "My template" },
                ]}
              />
              <label className="flex items-center gap-1 text-[11px] text-slate-400">
                <input type="number" min={0} max={60} className={inputCls} value={s.delay.days}
                  onChange={(e) => update(i, { delay: { ...s.delay, days: Number(e.target.value) } })} /> d
              </label>
              <label className="flex items-center gap-1 text-[11px] text-slate-400">
                <input type="number" min={0} max={23} className={inputCls} value={s.delay.hours}
                  onChange={(e) => update(i, { delay: { ...s.delay, hours: Number(e.target.value) } })} /> h
              </label>
              <label className="flex items-center gap-1 text-[11px] text-slate-400">
                <input type="number" min={0} max={59} className={inputCls} value={s.delay.minutes}
                  onChange={(e) => update(i, { delay: { ...s.delay, minutes: Number(e.target.value) } })} /> m
              </label>
              <label className="flex items-center gap-1.5 text-[11px] text-slate-400 cursor-pointer">
                <input type="checkbox" checked={s.delay.businessDaysOnly}
                  onChange={(e) => update(i, { delay: { ...s.delay, businessDaysOnly: e.target.checked } })} /> Business days
              </label>
            </div>
            {s.type === "email" && isFirstEmail && (
              <input className={inputCls} placeholder="Subject (template mode, or the AI's fallback)" value={s.template.subject}
                onChange={(e) => update(i, { template: { ...s.template, subject: e.target.value } })} />
            )}
            {s.type === "email" && !isFirstEmail && (
              <p className="text-[11px] text-slate-500 flex items-center gap-1"><Mail size={11} /> Sent as a reply in the same thread (“Re: …” subject).</p>
            )}
            {s.type === "linkedin_task" && (
              <p className="text-[11px] text-slate-500 flex items-center gap-1"><UserRoundPlus size={11} /> Creates a task in your Inbox with the note ready to copy. You send it on LinkedIn yourself.</p>
            )}
            <textarea rows={s.ai.mode === "template" ? 6 : 3} className={`${inputCls} font-mono text-xs`}
              placeholder={s.ai.mode === "ai" ? "Optional: a fallback body used if the AI writer fails" : "Email body"}
              value={s.template.body} onChange={(e) => update(i, { template: { ...s.template, body: e.target.value } })} />
          </div>
        );
      })}
      <div className="flex flex-wrap items-center gap-2">
        <Btn onClick={() => onChange([...steps, newStep()])} disabled={steps.length >= MAX_STEPS}><Plus size={12} /> Add step</Btn>
        <span className="text-[11px] text-slate-500">Variables: {VARS.join(" ")}</span>
      </div>
    </div>
  );
}
