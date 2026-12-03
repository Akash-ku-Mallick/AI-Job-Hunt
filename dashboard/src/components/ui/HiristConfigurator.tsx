"use client";

import ConfigCardHeader from "./ConfigCardHeader";
import { useMemo, useState } from "react";
import { Settings2, Save, X, Globe, Sparkles, Loader2 } from "lucide-react";
import toast from "react-hot-toast";
import { useGetHiristConfigQuery, useUpdateHiristConfigMutation, HiristConfigData } from "@/lib/store/api/configsApi";
import DarkSelect, { LLM_MODEL_OPTIONS } from "./DarkSelect";
import { getApiErrorMessage } from "@/lib/apiError";

const DEFAULT_HIRIST_CONFIG: HiristConfigData = {
  isEnabled: true,
  role: "",
  location: "",
  minexp: "",
  maxexp: "",
  posting: "3",
  workMode: "All",
  customUrl: "",
  salaryMin: "",
  salaryCurrency: "INR",
  salaryPeriod: "Yearly",
  customInstructions: "",
  minScore: 75,
  llmModel: "openai/gpt-oss-120b",
  resumeLink: "",
};

const POSTING_OPTIONS = [
  { value: "1", label: "Past 24 Hours" },
  { value: "3", label: "Past 3 Days" },
  { value: "7", label: "Past 7 Days" },
  { value: "15", label: "Past 15 Days" },
  { value: "30", label: "Past 30 Days" },
];

const SALARY_PERIOD_OPTIONS = [
  { value: "Yearly", label: "LPA (Yearly)" },
  { value: "Monthly", label: "Monthly" },
];

export default function HiristConfigurator() {
  const { data: fetchedConfig, isLoading } = useGetHiristConfigQuery();
  const [updateHiristConfig, { isLoading: isSaving }] = useUpdateHiristConfigMutation();

  const [savedOverride, setSavedOverride] = useState<HiristConfigData | null>(null);
  const config = useMemo<HiristConfigData>(
    () => ({ ...DEFAULT_HIRIST_CONFIG, ...(fetchedConfig || {}), ...(savedOverride || {}) }),
    [fetchedConfig, savedOverride]
  );

  const [isEditing, setIsEditing] = useState(false);
  const [editConfig, setEditConfig] = useState<HiristConfigData>(DEFAULT_HIRIST_CONFIG);

  const startEditing = () => {
    setEditConfig({ ...config });
    setIsEditing(true);
  };

  const handleSave = async () => {
    try {
      await updateHiristConfig(editConfig).unwrap();
      setSavedOverride(editConfig);
      setIsEditing(false);
      toast.success("Hirist configuration saved");
    } catch (error: unknown) {
      toast.error(getApiErrorMessage(error, "Failed to save configuration"));
    }
  };

  const handleCancel = () => {
    setEditConfig({ ...config });
    setIsEditing(false);
  };

  const updateConfig = <K extends keyof HiristConfigData>(field: K, value: HiristConfigData[K]) => {
    setEditConfig(prev => ({ ...prev, [field]: value }));
  };

  if (isLoading) {
    return (
      <div className="p-6 bg-[#121622] rounded-2xl border border-white/[0.08] text-[#7a8296] text-xs font-mono flex items-center gap-2">
        <Loader2 className="w-4 h-4 animate-spin text-blue-400" />
        <span>Loading Hirist configuration</span>
      </div>
    );
  }

  return (
    <div className="bg-[#121622] border border-white/[0.08] rounded-2xl p-5 sm:p-6 space-y-5">
      <ConfigCardHeader
        icon={<Globe size={18} strokeWidth={1.5} />}
        iconClassName="bg-[#1a1f2e] border-white/[0.08] text-teal-400"
        title="Hirist.tech search config"
        badge={<span className="px-2 py-0.5 rounded-md text-[11px] font-mono bg-[#0d1018] text-[#a3a9b8] border border-white/[0.08] whitespace-nowrap">
            Active provider
          </span>}
        description="Target high-density Indian tech roles with direct recruiter reach."
      >
          {/* isEnabled toggle */}
          <div className="flex items-center gap-2 bg-[#0d1018] px-3 py-1.5 rounded-lg border border-white/[0.08]" title="Enable or disable Hirist scraper across the application">
            <span className="text-xs font-medium text-[#a3a9b8]">
              {config.isEnabled !== false ? "Enabled" : "Disabled"}
            </span>
            <button
              onClick={async () => {
                const nextVal = config.isEnabled === false ? true : false;
                const updated = { ...config, isEnabled: nextVal };
                setSavedOverride(updated);
                setEditConfig(prev => ({ ...prev, isEnabled: nextVal }));
                try {
                  await updateHiristConfig(updated).unwrap();
                  toast.success(`Hirist scraper ${nextVal ? "enabled" : "disabled"}`);
                } catch {
                  toast.error("Failed to update status");
                }
              }}
              className={`w-9 h-5 rounded-full transition-colors relative flex items-center cursor-pointer ${config.isEnabled !== false ? 'bg-blue-600' : 'bg-slate-700'}`}
            >
              <div className={`w-3.5 h-3.5 bg-white rounded-full shadow-sm absolute transition-transform ${config.isEnabled !== false ? 'translate-x-4' : 'translate-x-0.5'}`} />
            </button>
          </div>

          {isEditing ? (
            <div className="flex gap-2">
              <button
                onClick={handleCancel}
                disabled={isSaving}
                className="px-3 py-1.5 rounded-lg border border-white/[0.08] bg-[#1a1f2e] hover:bg-white/[0.08] text-[#a3a9b8] hover:text-[#eef0f5] text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <X size={13} strokeWidth={1.5} />
                Cancel
              </button>
              <button
                onClick={handleSave}
                disabled={isSaving}
                className="px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <Save size={13} strokeWidth={1.5} />
                {isSaving ? "Saving" : "Save config"}
              </button>
            </div>
          ) : (
            <button
              onClick={startEditing}
              className="px-3 py-1.5 min-h-9 sm:min-h-0 rounded-lg border border-white/[0.08] bg-[#1a1f2e] hover:bg-white/[0.08] text-[#eef0f5] text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <Settings2 size={13} strokeWidth={1.5} />
              Edit config
            </button>
          )}
      </ConfigCardHeader>

      <div className="space-y-4">
        {/* Custom URL Field (Priority Override) */}
        <div className="space-y-1.5 bg-[#0d1018] p-4 rounded-xl border border-white/[0.07]">
          <div className="flex flex-wrap gap-2 items-center justify-between">
            <label className="text-xs font-medium text-[#eef0f5] flex items-center gap-1.5">
              <Globe size={13} strokeWidth={1.5} className="text-blue-400" />
              Hirist direct filter URL (overrides individual fields)
            </label>
            <span className="text-[11px] text-[#7a8296] font-mono">Exact match override</span>
          </div>
          {isEditing ? (
            <input
              type="text"
              value={editConfig.customUrl || ""}
              onChange={(e) => updateConfig("customUrl", e.target.value)}
              placeholder="https://www.hirist.tech/c/full-stack-jobs?minexp=2&maxexp=3"
              className="w-full bg-[#121622] border border-white/[0.08] rounded-lg px-3 py-2 text-xs text-[#eef0f5] placeholder-[#7a8296] focus:outline-none focus:border-blue-500/60 font-mono"
            />
          ) : (
            <div className="text-xs font-mono text-[#a3a9b8] truncate bg-[#121622] px-3 py-2 rounded-lg border border-white/[0.06]">
              {config.customUrl || <span className="text-[#7a8296]">None specified (using field filters below)</span>}
            </div>
          )}
          <p className="text-xs text-[#7a8296]">
            Paste any filtered search link from Hirist.tech to extract location IDs and experience bounds directly.
          </p>
        </div>

        <div className="grid grid-cols-[repeat(auto-fit,minmax(11rem,1fr))] gap-4">
          {/* Target Role */}
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-[#a3a9b8] block">Target role / category</label>
            {isEditing ? (
              <input
                type="text"
                value={editConfig.role || ""}
                onChange={(e) => updateConfig("role", e.target.value)}
                placeholder="Full Stack Developer"
                className="w-full bg-[#0d1018] border border-white/[0.08] rounded-lg px-3 py-2 text-xs text-[#eef0f5] placeholder-[#7a8296] focus:outline-none focus:border-blue-500/60"
              />
            ) : (
              <div className="text-xs font-medium text-[#eef0f5] bg-[#0d1018] px-3 py-2 rounded-lg border border-white/[0.07]">
                {config.role || <span className="text-[#7a8296] font-normal">Not set</span>}
              </div>
            )}
          </div>

          {/* Location */}
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-[#a3a9b8] block">Target locations</label>
            {isEditing ? (
              <input
                type="text"
                value={editConfig.location || ""}
                onChange={(e) => updateConfig("location", e.target.value)}
                placeholder="Gurgaon, Noida, Bangalore"
                className="w-full bg-[#0d1018] border border-white/[0.08] rounded-lg px-3 py-2 text-xs text-[#eef0f5] placeholder-[#7a8296] focus:outline-none focus:border-blue-500/60"
              />
            ) : (
              <div className="text-xs font-medium text-[#eef0f5] bg-[#0d1018] px-3 py-2 rounded-lg border border-white/[0.07]">
                {config.location || <span className="text-[#7a8296] font-normal">Not set</span>}
              </div>
            )}
          </div>

          {/* Min / Max Exp */}
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-[#a3a9b8] block">Experience (min – max yrs)</label>
            {isEditing ? (
              <div className="flex gap-2">
                <input
                  type="number"
                  value={editConfig.minexp || "2"}
                  onChange={(e) => updateConfig("minexp", e.target.value)}
                  placeholder="Min"
                  className="w-1/2 bg-[#0d1018] border border-white/[0.08] rounded-lg px-3 py-2 text-xs text-[#eef0f5] focus:outline-none focus:border-blue-500/60 tabular-nums"
                />
                <input
                  type="number"
                  value={editConfig.maxexp || "3"}
                  onChange={(e) => updateConfig("maxexp", e.target.value)}
                  placeholder="Max"
                  className="w-1/2 bg-[#0d1018] border border-white/[0.08] rounded-lg px-3 py-2 text-xs text-[#eef0f5] focus:outline-none focus:border-blue-500/60 tabular-nums"
                />
              </div>
            ) : (
              <div className="text-xs font-medium text-[#eef0f5] font-mono tabular-nums bg-[#0d1018] px-3 py-2 rounded-lg border border-white/[0.07]">
                {config.minexp || "2"} – {config.maxexp || "3"} years
              </div>
            )}
          </div>

          {/* Posting Age */}
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-[#a3a9b8] block">Posted within</label>
            {isEditing ? (
              <DarkSelect
                options={POSTING_OPTIONS}
                value={editConfig.posting || "3"}
                onChange={(val) => updateConfig("posting", val)}
                accentColor="cyan"
              />
            ) : (
              <div className="text-xs font-medium text-[#eef0f5] bg-[#0d1018] px-3 py-2 rounded-lg border border-white/[0.07]">
                {config.posting === "1" ? "Past 24 Hours" : `Past ${config.posting || "3"} Days`}
              </div>
            )}
          </div>
        </div>

        {/* Second Row: Salary & Threshold */}
        <div className="grid grid-cols-[repeat(auto-fit,minmax(11rem,1fr))] gap-4">
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-[#a3a9b8] block">Min salary filter</label>
            {isEditing ? (
              <div className="flex gap-2">
                <input
                  type="text"
                  value={editConfig.salaryMin || ""}
                  onChange={(e) => updateConfig("salaryMin", e.target.value)}
                  placeholder="1200000"
                  className="w-2/3 bg-[#0d1018] border border-white/[0.08] rounded-lg px-3 py-2 text-xs text-[#eef0f5] focus:outline-none focus:border-blue-500/60 tabular-nums"
                />
                <div className="w-1/3">
                  <DarkSelect
                    options={SALARY_PERIOD_OPTIONS}
                    value={editConfig.salaryPeriod || "Yearly"}
                    onChange={(val) => updateConfig("salaryPeriod", val)}
                    accentColor="cyan"
                    compact
                  />
                </div>
              </div>
            ) : (
              <div className="text-xs font-medium text-[#eef0f5] font-mono tabular-nums bg-[#0d1018] px-3 py-2 rounded-lg border border-white/[0.07]">
                ₹{config.salaryMin || "12,00,000"} {config.salaryPeriod || "Yearly"}
              </div>
            )}
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-[#a3a9b8] block">Min match score</label>
            {isEditing ? (
              <input
                type="number"
                min={50}
                max={100}
                value={editConfig.minScore ?? 75}
                onChange={(e) => updateConfig("minScore", Number(e.target.value))}
                className="w-full bg-[#0d1018] border border-white/[0.08] rounded-lg px-3 py-2 text-xs text-[#eef0f5] focus:outline-none focus:border-blue-500/60 tabular-nums"
              />
            ) : (
              <div className="text-xs font-semibold text-emerald-400 font-mono tabular-nums bg-[#0d1018] px-3 py-2 rounded-lg border border-white/[0.07]">
                {config.minScore ?? 75}% threshold
              </div>
            )}
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-[#a3a9b8] block">LLM evaluation model</label>
            {isEditing ? (
              <DarkSelect
                options={LLM_MODEL_OPTIONS}
                value={editConfig.llmModel || "openai/gpt-oss-120b"}
                onChange={(val) => updateConfig("llmModel", val)}
                accentColor="cyan"
                isSearchable
              />
            ) : (
              <div className="text-xs font-medium text-[#a3a9b8] font-mono bg-[#0d1018] px-3 py-2 rounded-lg border border-white/[0.07] truncate">
                {config.llmModel || "openai/gpt-oss-120b"}
              </div>
            )}
          </div>
        </div>

        {/* Custom AI Filtering Instructions */}
        <div className="space-y-1.5">
          <label className="text-xs font-medium text-[#a3a9b8] flex items-center gap-1.5">
            <Sparkles size={13} strokeWidth={1.5} className="text-[#7a8296]" />
            AI fit &amp; screening instructions
          </label>
          {isEditing ? (
            <textarea
              rows={3}
              value={editConfig.customInstructions || ""}
              onChange={(e) => updateConfig("customInstructions", e.target.value)}
              placeholder="e.g. Prioritize Next.js, MERN, React Native, and RAG. Ignore Angular/.NET"
              className="w-full bg-[#0d1018] border border-white/[0.08] rounded-lg px-3 py-2 text-xs text-[#eef0f5] placeholder-[#7a8296] focus:outline-none focus:border-blue-500/60"
            />
          ) : (
            <div className="text-xs text-[#a3a9b8] bg-[#0d1018] px-3 py-2 rounded-lg border border-white/[0.07] whitespace-pre-wrap">
              {config.customInstructions || "No custom instructions defined."}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
