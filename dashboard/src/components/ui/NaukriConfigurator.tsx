"use client";

import ConfigCardHeader from "./ConfigCardHeader";
import { useMemo, useState } from "react";
import { Settings2, Save, X, Globe, Sparkles, Briefcase, MapPin, Calendar, DollarSign, Bot, Layers, Loader2 } from "lucide-react";
import toast from "react-hot-toast";
import { useGetNaukriConfigQuery, useUpdateNaukriConfigMutation, NaukriConfigData } from "@/lib/store/api/configsApi";
import DarkSelect, { LLM_MODEL_OPTIONS } from "./DarkSelect";
import { getApiErrorMessage } from "@/lib/apiError";

// Mirrors Naukri's own "Freshness" filter (sent as the jobAge URL param)
const JOB_AGE_OPTIONS = [
  { value: "1", label: "Last 1 day" },
  { value: "3", label: "Last 3 days" },
  { value: "7", label: "Last 7 days" },
  { value: "15", label: "Last 15 days" },
  { value: "30", label: "Last 30 days" },
  { value: "all", label: "Any time (no freshness filter)" },
];

const DEFAULT_MAX_JOBS = 60;

const WORK_MODE_OPTIONS = [
  { value: "All", label: "All Modes (Remote, Hybrid, On-site)" },
  { value: "Remote", label: "Remote / Work from Home" },
  { value: "Hybrid", label: "Hybrid" },
  { value: "On-site", label: "On-site" },
];

const SALARY_PERIOD_OPTIONS = [
  { value: "Yearly", label: "PA (LPA)" },
  { value: "Monthly", label: "Monthly" },
];

const DEFAULT_NAUKRI_CONFIG: NaukriConfigData = {
  isEnabled: true,
  role: "",
  location: "",
  experience: "",
  jobAge: "3",
  workMode: "All",
  maxJobs: DEFAULT_MAX_JOBS,
  salaryMin: "",
  salaryCurrency: "INR",
  salaryPeriod: "Yearly",
  customInstructions: "",
  minScore: 75,
  llmModel: "openai/gpt-oss-120b",
};

export default function NaukriConfigurator() {
  const { data: fetchedConfig, isLoading } = useGetNaukriConfigQuery();
  const [updateNaukriConfig, { isLoading: isSaving }] = useUpdateNaukriConfigMutation();

  const [savedOverride, setSavedOverride] = useState<NaukriConfigData | null>(null);
  const config = useMemo<NaukriConfigData>(
    () => ({ ...DEFAULT_NAUKRI_CONFIG, ...(fetchedConfig || {}), ...(savedOverride || {}) }),
    [fetchedConfig, savedOverride]
  );

  const [isEditing, setIsEditing] = useState(false);
  const [editConfig, setEditConfig] = useState<NaukriConfigData>(DEFAULT_NAUKRI_CONFIG);

  const startEditing = () => {
    setEditConfig({ ...config });
    setIsEditing(true);
  };

  const handleSave = async () => {
    try {
      // customUrl is no longer supported; drop any legacy value so it can't override the fields
      const cleanConfig: NaukriConfigData = { ...editConfig };
      delete (cleanConfig as { customUrl?: unknown }).customUrl;
      await updateNaukriConfig(cleanConfig).unwrap();
      setSavedOverride(cleanConfig);
      setIsEditing(false);
      toast.success("Naukri.com configuration saved");
    } catch (error: unknown) {
      toast.error(getApiErrorMessage(error, "Failed to save configuration"));
    }
  };

  const handleCancel = () => {
    setEditConfig({ ...config });
    setIsEditing(false);
  };

  const selectedModel = LLM_MODEL_OPTIONS.find(
    (o) => o.value === ((isEditing ? editConfig.llmModel : config.llmModel) || "openai/gpt-oss-120b")
  );

  const updateConfig = <K extends keyof NaukriConfigData>(field: K, value: NaukriConfigData[K]) => {
    setEditConfig(prev => ({ ...prev, [field]: value }));
  };

  if (isLoading) {
    return (
      <div className="p-6 bg-[#121622] rounded-2xl border border-white/[0.08] text-[#7a8296] text-xs font-mono flex items-center gap-2">
        <Loader2 className="w-4 h-4 animate-spin text-blue-400" />
        <span>Loading Naukri configuration</span>
      </div>
    );
  }

  return (
    <div className="bg-[#121622] border border-white/[0.08] rounded-2xl p-5 sm:p-6 space-y-5">
      <ConfigCardHeader
        icon={<Globe size={18} strokeWidth={1.5} />}
        iconClassName="bg-[#1a1f2e] border-white/[0.08] text-amber-400"
        title="Naukri.com search config"
        badge={<span className="px-2 py-0.5 rounded-md text-[11px] font-mono bg-[#0d1018] text-[#a3a9b8] border border-white/[0.08]">
            Single-query multi-city
          </span>}
        description="Target multi-city Indian tech roles with single-query efficiency and salary/experience filters."
      >
          {/* isEnabled toggle */}
          <div className="flex items-center gap-2 bg-[#0d1018] px-3 py-1.5 rounded-lg border border-white/[0.08]" title="Enable or disable Naukri scraper across the application">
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
                  await updateNaukriConfig(updated).unwrap();
                  toast.success(`Naukri scraper ${nextVal ? "enabled" : "disabled"}`);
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
        <div className="grid grid-cols-[repeat(auto-fit,minmax(11rem,1fr))] gap-4">
          {/* Target Role / Keywords */}
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-[#a3a9b8] flex items-center gap-1.5">
              <Briefcase size={12} strokeWidth={1.5} className="text-[#7a8296]" />
              Keywords / roles
            </label>
            {isEditing ? (
              <input
                type="text"
                value={editConfig.role || ""}
                onChange={(e) => updateConfig("role", e.target.value)}
                placeholder="Full Stack Developer, Java Full Stack"
                className="w-full bg-[#0d1018] border border-white/[0.08] rounded-lg px-3 py-2 text-xs text-[#eef0f5] placeholder-[#7a8296] focus:outline-none focus:border-blue-500/60"
              />
            ) : (
              <div className="text-xs font-medium text-[#eef0f5] bg-[#0d1018] px-3 py-2 rounded-lg border border-white/[0.07] truncate" title={config.role}>
                {config.role || <span className="text-[#7a8296] font-normal">Not set</span>}
              </div>
            )}
            <span className="text-[11px] text-[#7a8296]">Comma-separated</span>
          </div>

          {/* Location */}
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-[#a3a9b8] flex items-center gap-1.5">
              <MapPin size={12} strokeWidth={1.5} className="text-[#7a8296]" />
              Locations (multi)
            </label>
            {isEditing ? (
              <input
                type="text"
                value={editConfig.location || ""}
                onChange={(e) => updateConfig("location", e.target.value)}
                placeholder="Mohali, Noida, Gurgaon"
                className="w-full bg-[#0d1018] border border-white/[0.08] rounded-lg px-3 py-2 text-xs text-[#eef0f5] placeholder-[#7a8296] focus:outline-none focus:border-blue-500/60"
              />
            ) : (
              <div className="text-xs font-medium text-[#eef0f5] bg-[#0d1018] px-3 py-2 rounded-lg border border-white/[0.07] truncate" title={config.location}>
                {config.location || <span className="text-[#7a8296] font-normal">Not set</span>}
              </div>
            )}
            <span className="text-[11px] text-[#7a8296]">All scraped in one query</span>
          </div>

          {/* Experience */}
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-[#a3a9b8] flex items-center gap-1.5">
              <Calendar size={12} strokeWidth={1.5} className="text-[#7a8296]" />
              Experience (years)
            </label>
            {isEditing ? (
              <input
                type="number"
                min="0"
                max="30"
                value={editConfig.experience || "3"}
                onChange={(e) => updateConfig("experience", e.target.value)}
                placeholder="3"
                className="w-full bg-[#0d1018] border border-white/[0.08] rounded-lg px-3 py-2 text-xs text-[#eef0f5] focus:outline-none focus:border-blue-500/60 tabular-nums"
              />
            ) : (
              <div className="text-xs font-medium text-[#eef0f5] font-mono tabular-nums bg-[#0d1018] px-3 py-2 rounded-lg border border-white/[0.07]">
                {config.experience || "3"} years
              </div>
            )}
            <span className="text-[11px] text-[#7a8296]">Target experience</span>
          </div>

          {/* Posting Age */}
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-[#a3a9b8] block">Freshness / posted</label>
            {isEditing ? (
              <DarkSelect
                options={JOB_AGE_OPTIONS}
                value={editConfig.jobAge || "3"}
                onChange={(val) => updateConfig("jobAge", val)}
                accentColor="amber"
              />
            ) : (
              <div className="text-xs font-medium text-[#eef0f5] bg-[#0d1018] px-3 py-2 rounded-lg border border-white/[0.07]">
                {JOB_AGE_OPTIONS.find((o) => o.value === (config.jobAge || "3"))?.label || "Last 3 days"}
              </div>
            )}
            <span className="text-[11px] text-[#7a8296]">Naukri Freshness filter</span>
          </div>
        </div>

        {/* Salary & Work Mode Settings */}
        <div className="grid grid-cols-[repeat(auto-fit,minmax(11rem,1fr))] gap-4 pt-2">
          {/* Max jobs per run */}
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-[#a3a9b8] flex items-center gap-1.5">
              <Layers size={12} strokeWidth={1.5} className="text-[#7a8296]" />
              Max jobs to scrape
            </label>
            {isEditing ? (
              <input
                type="number"
                min="20"
                max="200"
                step="20"
                value={editConfig.maxJobs ?? DEFAULT_MAX_JOBS}
                onChange={(e) => updateConfig("maxJobs", parseInt(e.target.value) || DEFAULT_MAX_JOBS)}
                className="w-full bg-[#0d1018] border border-white/[0.08] rounded-lg px-3 py-2 text-xs text-[#eef0f5] focus:outline-none focus:border-blue-500/60 tabular-nums"
              />
            ) : (
              <div className="text-xs font-medium text-[#eef0f5] font-mono tabular-nums bg-[#0d1018] px-3 py-2 rounded-lg border border-white/[0.07]">
                {config.maxJobs ?? DEFAULT_MAX_JOBS} jobs / run
              </div>
            )}
            <span className="text-[11px] text-[#7a8296] tabular-nums">20 per page, ~6s per job</span>
          </div>

          {/* Work Mode */}
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-[#a3a9b8] block">Work mode</label>
            {isEditing ? (
              <DarkSelect
                options={WORK_MODE_OPTIONS}
                value={editConfig.workMode || "All"}
                onChange={(val) => updateConfig("workMode", val)}
                accentColor="amber"
              />
            ) : (
              <div className="text-xs font-medium text-[#eef0f5] bg-[#0d1018] px-3 py-2 rounded-lg border border-white/[0.07]">
                {config.workMode || "All"}
              </div>
            )}
          </div>

          {/* Min Salary */}
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-[#a3a9b8] flex items-center gap-1.5">
              <DollarSign size={12} strokeWidth={1.5} className="text-[#7a8296]" />
              Minimum target salary
            </label>
            {isEditing ? (
              <div className="flex gap-2">
                <input
                  type="text"
                  value={editConfig.salaryMin || ""}
                  onChange={(e) => updateConfig("salaryMin", e.target.value)}
                  placeholder="1000000"
                  className="w-2/3 bg-[#0d1018] border border-white/[0.08] rounded-lg px-3 py-2 text-xs text-[#eef0f5] focus:outline-none focus:border-blue-500/60 tabular-nums"
                />
                <div className="w-1/3">
                  <DarkSelect
                    options={SALARY_PERIOD_OPTIONS}
                    value={editConfig.salaryPeriod || "Yearly"}
                    onChange={(val) => updateConfig("salaryPeriod", val)}
                    accentColor="amber"
                    compact
                  />
                </div>
              </div>
            ) : (
              <div className="text-xs font-medium text-emerald-400 font-mono tabular-nums bg-[#0d1018] px-3 py-2 rounded-lg border border-white/[0.07]">
                ₹{Number(config.salaryMin || 1000000).toLocaleString('en-IN')} / {config.salaryPeriod || "Yearly"}
              </div>
            )}
          </div>

          {/* AI LLM Model */}
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-[#a3a9b8] flex items-center gap-1.5">
              <Bot size={12} strokeWidth={1.5} className="text-[#7a8296]" />
              Fast LLM qualification model
            </label>
            {isEditing ? (
              <DarkSelect
                options={LLM_MODEL_OPTIONS}
                value={editConfig.llmModel || "openai/gpt-oss-120b"}
                onChange={(val) => updateConfig("llmModel", val)}
                accentColor="amber"
                isSearchable
              />
            ) : (
              <div className="text-xs font-medium text-[#eef0f5] font-mono bg-[#0d1018] px-3 py-2 rounded-lg border border-white/[0.07] truncate">
                {selectedModel?.label || config.llmModel || "openai/gpt-oss-120b"}
              </div>
            )}
            <span className={`text-[11px] leading-snug block ${selectedModel?.isDisabled ? "text-rose-400" : "text-[#7a8296]"}`}>
              {selectedModel?.description || "Falls back to sibling Groq models if rate limited."}
            </span>
          </div>
        </div>

        {/* AI Custom Filtering Instructions & Min Score */}
        <div className="space-y-2 pt-3 border-t border-white/[0.06]">
          <div className="flex flex-wrap gap-2 items-center justify-between">
            <label className="text-xs font-medium text-[#eef0f5] flex items-center gap-1.5">
              <Sparkles size={13} strokeWidth={1.5} className="text-blue-400" />
              AI pre-filter &amp; qualification instructions (Tier 2 evaluation)
            </label>
            <div className="flex items-center gap-2">
              <span className="text-xs text-[#7a8296]">Min score:</span>
              {isEditing ? (
                <input
                  type="number"
                  min="0"
                  max="100"
                  value={editConfig.minScore || 75}
                  onChange={(e) => updateConfig("minScore", parseInt(e.target.value) || 0)}
                  className="w-16 bg-[#0d1018] border border-white/[0.08] rounded-lg px-2 py-1 text-xs text-[#eef0f5] text-center focus:outline-none focus:border-blue-500/60 tabular-nums"
                />
              ) : (
                <span className="px-2 py-0.5 rounded-md text-xs font-medium bg-[#0d1018] text-emerald-400 border border-white/[0.08] font-mono tabular-nums">
                  {config.minScore || 75}%
                </span>
              )}
            </div>
          </div>
          {isEditing ? (
            <textarea
              rows={3}
              value={editConfig.customInstructions || ""}
              onChange={(e) => updateConfig("customInstructions", e.target.value)}
              placeholder="e.g. Prioritize Full Stack roles with React, Next.js, Node.js or Java Fullstack"
              className="w-full bg-[#0d1018] border border-white/[0.08] rounded-lg p-3 text-xs text-[#eef0f5] placeholder-[#7a8296] focus:outline-none focus:border-blue-500/60 leading-relaxed font-sans"
            />
          ) : (
            <div className="text-xs text-[#a3a9b8] bg-[#0d1018] p-3 rounded-lg border border-white/[0.07] leading-relaxed">
              {config.customInstructions || "No custom AI filtering instructions specified."}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
