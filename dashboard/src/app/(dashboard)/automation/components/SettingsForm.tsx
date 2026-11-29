"use client";

import { useState } from "react";
import { Loader2, Save, Settings2 } from "lucide-react";
import toast from "react-hot-toast";
import {
  AutomationSettings,
  AutomationSource,
  useGetAutomationSettingsQuery,
  useUpdateAutomationSettingsMutation,
} from "@/lib/store/api/automationApi";
import DarkSelect from "@/components/ui/DarkSelect";
import { getErrorMessage } from "./format";

const SOURCES: { id: AutomationSource; label: string }[] = [
  { id: "linkedin", label: "LinkedIn" },
  { id: "indeed", label: "Indeed" },
  { id: "hirist", label: "Hirist" },
  { id: "naukri", label: "Naukri" },
  { id: "greenhouse", label: "Greenhouse" },
];

const INTERVAL_PRESETS = [60, 120, 180, 360, 720, 1440];
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

const inputClass =
  "w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-sm text-slate-100 focus:outline-none focus:border-indigo-500/60 focus:ring-1 focus:ring-indigo-500/30";
const labelClass = "text-[11px] uppercase tracking-wider text-slate-500 font-bold";

function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors cursor-pointer ${
        checked ? "bg-indigo-600 border-indigo-500" : "bg-slate-800 border-slate-700"
      }`}
    >
      <span
        className={`inline-block h-4 w-4 rounded-full bg-white shadow transition-transform ${
          checked ? "translate-x-6" : "translate-x-1"
        }`}
      />
    </button>
  );
}

export default function SettingsForm() {
  const { data, isLoading, isError } = useGetAutomationSettingsQuery();

  return (
    <section className="bg-slate-900/80 border border-slate-800/80 rounded-3xl p-5 sm:p-6 shadow-xl space-y-5">
      <div className="flex items-center gap-3">
        <div className="w-10 h-10 rounded-2xl bg-indigo-500/10 border border-indigo-500/20 text-indigo-400 flex items-center justify-center">
          <Settings2 className="w-5 h-5" />
        </div>
        <h2 className="text-lg font-bold text-white tracking-tight">Schedule & rules</h2>
      </div>
      {isLoading && <p className="text-sm text-slate-400">Loading settings…</p>}
      {isError && <p className="text-sm text-rose-300">Could not load automation settings.</p>}
      {data?.settings && <SettingsFields key={data.settings.updatedAt || "defaults"} initial={data.settings} />}
    </section>
  );
}

function SettingsFields({ initial }: { initial: AutomationSettings }) {
  const [updateSettings, { isLoading: isSaving }] = useUpdateAutomationSettingsMutation();

  const [enabled, setEnabled] = useState(initial.enabled);
  const [intervalMinutes, setIntervalMinutes] = useState(initial.intervalMinutes);
  const [customInterval, setCustomInterval] = useState(!INTERVAL_PRESETS.includes(initial.intervalMinutes));
  const [sources, setSources] = useState<AutomationSource[]>(initial.sources);
  const [start, setStart] = useState(initial.activeHours.start);
  const [end, setEnd] = useState(initial.activeHours.end);
  const [maxJobsPerRun, setMaxJobsPerRun] = useState(initial.maxJobsPerRun);
  const [dailyEmailCap, setDailyEmailCap] = useState(initial.dailyEmailCap);
  const [autoSendEnabled, setAutoSendEnabled] = useState(initial.autoSend.enabled);
  const [minScore, setMinScore] = useState(initial.autoSend.minScore);
  const [emailWriting, setEmailWriting] = useState<"ai" | "template">(initial.emailWriting === "template" ? "template" : "ai");

  const toggleSource = (id: AutomationSource) =>
    setSources((prev) => (prev.includes(id) ? prev.filter((s) => s !== id) : [...prev, id]));

  const validate = (): string | null => {
    if (!Number.isInteger(intervalMinutes) || intervalMinutes < 30) return "Interval must be at least 30 minutes.";
    if (sources.length === 0) return "Pick at least one source.";
    if (!HHMM.test(start) || !HHMM.test(end)) return "Active hours must be HH:MM.";
    if (!Number.isInteger(maxJobsPerRun) || maxJobsPerRun < 1 || maxJobsPerRun > 50) return "Max jobs per run must be 1–50.";
    if (!Number.isInteger(dailyEmailCap) || dailyEmailCap < 1 || dailyEmailCap > 50) return "Daily email cap must be 1–50.";
    if (!Number.isFinite(minScore) || minScore < 50 || minScore > 100) return "Minimum score must be 50–100.";
    return null;
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const problem = validate();
    if (problem) {
      toast.error(problem);
      return;
    }
    try {
      await updateSettings({
        enabled,
        intervalMinutes,
        sources,
        activeHours: { start, end },
        maxJobsPerRun,
        dailyEmailCap,
        // Only verified addresses are ever auto-sent, so this is no longer a choice
        autoSend: { enabled: autoSendEnabled, minScore, requireVerified: true },
        emailWriting,
      }).unwrap();
      toast.success("Automation settings saved");
    } catch (err) {
      toast.error(getErrorMessage(err, "Failed to save settings"));
    }
  };

  return (
    <form onSubmit={handleSave} className="space-y-5">
      <div className="flex items-center justify-between gap-4 rounded-2xl bg-slate-950/60 border border-slate-800 px-4 py-3">
        <div>
          <p className="text-sm font-semibold text-slate-100">Run automatically</p>
          <p className="text-xs text-slate-400">Scrape, score and reach out on a schedule.</p>
        </div>
        <Toggle checked={enabled} onChange={setEnabled} label="Enable automation" />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <label className="space-y-1.5 block">
          <span className={labelClass}>Run every</span>
          <DarkSelect
            options={[
              ...INTERVAL_PRESETS.map((m) => ({ value: String(m), label: `${m / 60} hour${m === 60 ? "" : "s"}` })),
              { value: "custom", label: "Custom…" },
            ]}
            value={customInterval ? "custom" : String(intervalMinutes)}
            onChange={(val) => {
              if (val === "custom") {
                setCustomInterval(true);
              } else {
                setCustomInterval(false);
                setIntervalMinutes(Number(val));
              }
            }}
            aria-label="Run every"
          />
        </label>
        {customInterval && (
          <label className="space-y-1.5 block">
            <span className={labelClass}>Custom interval (minutes, ≥ 30)</span>
            <input
              type="number"
              min={30}
              step={5}
              className={inputClass}
              value={Number.isFinite(intervalMinutes) ? intervalMinutes : ""}
              onChange={(e) => setIntervalMinutes(parseInt(e.target.value, 10))}
            />
          </label>
        )}
      </div>

      <div className="space-y-1.5">
        <span className={labelClass}>Sources</span>
        <div className="flex flex-wrap gap-2">
          {SOURCES.map((s) => {
            const on = sources.includes(s.id);
            return (
              <label
                key={s.id}
                className={`flex items-center gap-2 px-3 py-1.5 rounded-xl border text-xs font-semibold cursor-pointer transition-colors ${
                  on
                    ? "bg-indigo-500/15 border-indigo-500/40 text-indigo-200"
                    : "bg-slate-950 border-slate-800 text-slate-400 hover:text-slate-200"
                }`}
              >
                <input type="checkbox" className="accent-indigo-500" checked={on} onChange={() => toggleSource(s.id)} />
                {s.label}
              </label>
            );
          })}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4">
        <label className="space-y-1.5 block">
          <span className={labelClass}>Active from</span>
          <input type="time" className={inputClass} value={start} onChange={(e) => setStart(e.target.value)} />
        </label>
        <label className="space-y-1.5 block">
          <span className={labelClass}>Active until</span>
          <input type="time" className={inputClass} value={end} onChange={(e) => setEnd(e.target.value)} />
        </label>
        <label className="space-y-1.5 block">
          <span className={labelClass}>Max jobs per run</span>
          <input
            type="number"
            min={1}
            max={50}
            className={inputClass}
            value={Number.isFinite(maxJobsPerRun) ? maxJobsPerRun : ""}
            onChange={(e) => setMaxJobsPerRun(parseInt(e.target.value, 10))}
          />
        </label>
        <label className="space-y-1.5 block">
          <span className={labelClass}>Daily email cap</span>
          <input
            type="number"
            min={1}
            max={50}
            className={inputClass}
            value={Number.isFinite(dailyEmailCap) ? dailyEmailCap : ""}
            onChange={(e) => setDailyEmailCap(parseInt(e.target.value, 10))}
          />
        </label>
      </div>

      <label className="space-y-1.5 block">
        <span className={labelClass}>Email writing</span>
        <DarkSelect
          options={[
            { value: "ai", label: "AI-written from your resume (default)" },
            { value: "template", label: "My saved template" },
          ]}
          value={emailWriting}
          onChange={(val) => setEmailWriting(val === "template" ? "template" : "ai")}
          aria-label="Email writing"
        />
        <p className="text-xs text-slate-500">
          AI-written emails are only sent automatically after you have sent 10 of them yourself; until then they wait
          for your approval.
        </p>
      </label>

      <div className="rounded-2xl bg-slate-950/60 border border-slate-800 p-4 space-y-4">
        <div className="flex items-center justify-between gap-4">
          <div>
            <p className="text-sm font-semibold text-slate-100">Auto-send outreach</p>
            <p className="text-xs text-slate-400">
              Jobs scoring ≥ {Number.isFinite(minScore) ? minScore : "X"} with a verified recruiter email are
              emailed automatically; everything else waits for you on Telegram or here.
            </p>
          </div>
          <Toggle checked={autoSendEnabled} onChange={setAutoSendEnabled} label="Enable auto-send" />
        </div>
        <div className={`grid grid-cols-1 sm:grid-cols-2 gap-4 ${autoSendEnabled ? "" : "opacity-50"}`}>
          <label className="space-y-1.5 block">
            <span className={labelClass}>Minimum score (50–100)</span>
            <input
              type="number"
              min={50}
              max={100}
              disabled={!autoSendEnabled}
              className={inputClass}
              value={Number.isFinite(minScore) ? minScore : ""}
              onChange={(e) => setMinScore(parseFloat(e.target.value))}
            />
          </label>
        </div>
      </div>

      <div className="flex justify-end">
        <button
          type="submit"
          disabled={isSaving}
          className="flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-bold bg-indigo-600 hover:bg-indigo-500 text-white disabled:opacity-50 transition-colors cursor-pointer"
        >
          {isSaving ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />}
          Save settings
        </button>
      </div>
    </form>
  );
}
