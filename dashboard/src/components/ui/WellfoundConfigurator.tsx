"use client";

import ConfigCardHeader from "./ConfigCardHeader";
import { useMemo, useState } from "react";
import { Settings2, Save, X, Rocket, Sparkles, Briefcase, MapPin, Calendar, DollarSign, Bot, Layers, Tag, Hash, Loader2 } from "lucide-react";
import toast from "react-hot-toast";
import { useGetWellfoundConfigQuery, useUpdateWellfoundConfigMutation, WellfoundConfigData } from "@/lib/store/api/configsApi";
import DarkSelect, { LLM_MODEL_OPTIONS } from "./DarkSelect";
import { getApiErrorMessage } from "@/lib/apiError";

const WORK_MODE_OPTIONS = [
  { value: "all", label: "All Modes" },
  { value: "remote", label: "Remote Only" },
  { value: "hybrid", label: "Hybrid Only" },
  { value: "onsite", label: "In-Office Only" },
];

const JOB_TYPE_OPTIONS = [
  { value: "full_time", label: "Full Time" },
  { value: "part_time", label: "Part Time" },
  { value: "contract", label: "Contract" },
  { value: "internship", label: "Internship" },
];

const DEFAULT_MAX_JOBS = 30;

const DEFAULT_WELLFOUND_CONFIG: WellfoundConfigData = {
  isEnabled: false,
  role: "",
  locationTagIds: "",
  remoteCompanyLocationTagIds: "",
  roleTagIds: "",
  skillTagIds: "",
  yearsExperienceMin: "3",
  yearsExperienceMax: "4",
  includeJobsWithoutExperience: true,
  jobTypes: "full_time",
  workMode: "remote",
  salaryMin: "",
  salaryMax: "",
  maxJobs: DEFAULT_MAX_JOBS,
  apolloSignature: "",
  wfCfp: "",
  operationId: "",
  customInstructions: "",
  minScore: 75,
  llmModel: "openai/gpt-oss-120b",
};

export default function WellfoundConfigurator() {
  const { data: fetchedConfig, isLoading } = useGetWellfoundConfigQuery();
  const [updateWellfoundConfig, { isLoading: isSaving }] = useUpdateWellfoundConfigMutation();

  const [savedOverride, setSavedOverride] = useState<WellfoundConfigData | null>(null);
  const config = useMemo<WellfoundConfigData>(
    () => ({ ...DEFAULT_WELLFOUND_CONFIG, ...(fetchedConfig || {}), ...(savedOverride || {}) }),
    [fetchedConfig, savedOverride]
  );

  const [isEditing, setIsEditing] = useState(false);
  const [editConfig, setEditConfig] = useState<WellfoundConfigData>(DEFAULT_WELLFOUND_CONFIG);

  const startEditing = () => {
    setEditConfig({ ...config });
    setIsEditing(true);
  };

  const handleSave = async () => {
    try {
      await updateWellfoundConfig(editConfig).unwrap();
      setSavedOverride(editConfig);
      setIsEditing(false);
      toast.success("Wellfound configuration saved");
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

  const updateConfig = <K extends keyof WellfoundConfigData>(field: K, value: WellfoundConfigData[K]) => {
    setEditConfig(prev => ({ ...prev, [field]: value }));
  };

  if (isLoading) {
    return (
      <div className="p-6 bg-[#121622] rounded-2xl border border-white/[0.08] text-[#7a8296] text-xs font-mono flex items-center gap-2">
        <Loader2 className="w-4 h-4 animate-spin text-blue-400" />
        <span>Loading Wellfound configuration</span>
      </div>
    );
  }

  return (
    <div className="bg-[#121622] border border-white/[0.08] rounded-2xl p-5 sm:p-6 space-y-5">
      <ConfigCardHeader
        icon={<Rocket size={18} strokeWidth={1.5} />}
        iconClassName="bg-[#1a1f2e] border-white/[0.08] text-rose-400"
        title="Wellfound (AngelList) config"
        badge={<span className="px-2 py-0.5 rounded-md text-[11px] font-mono bg-[#0d1018] text-[#a3a9b8] border border-white/[0.08]">
            Startup jobs · GraphQL
          </span>}
        description="Search startup roles on Wellfound using role, skill, and location GraphQL tag IDs."
      >
          {/* isEnabled toggle */}
          <div className="flex items-center gap-2 bg-[#0d1018] px-3 py-1.5 rounded-lg border border-white/[0.08]" title="Enable or disable Wellfound scraper across the application">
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
                  await updateWellfoundConfig(updated).unwrap();
                  toast.success(`Wellfound scraper ${nextVal ? "enabled" : "disabled"}`);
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
        {/* Tag IDs Section */}
        <div className="grid grid-cols-[repeat(auto-fit,minmax(11rem,1fr))] gap-4">
          {/* Role Tag IDs */}
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-[#a3a9b8] flex items-center gap-1.5">
              <Briefcase size={12} strokeWidth={1.5} className="text-[#7a8296]" />
              Role tag IDs
            </label>
            {isEditing ? (
              <input
                type="text"
                value={editConfig.roleTagIds || ""}
                onChange={(e) => updateConfig("roleTagIds", e.target.value)}
                placeholder="151711, 151718"
                className="w-full bg-[#0d1018] border border-white/[0.08] rounded-lg px-3 py-2 text-xs text-[#eef0f5] placeholder-[#7a8296] focus:outline-none focus:border-blue-500/60 font-mono"
              />
            ) : (
              <div className="text-xs font-mono text-[#eef0f5] bg-[#0d1018] px-3 py-2 rounded-lg border border-white/[0.07] truncate" title={config.roleTagIds}>
                {config.roleTagIds || <span className="text-[#7a8296] font-sans">Not set</span>}
              </div>
            )}
            <span className="text-[11px] text-[#7a8296]">Comma-separated from Wellfound URL</span>
          </div>

          {/* Skill Tag IDs */}
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-[#a3a9b8] flex items-center gap-1.5">
              <Tag size={12} strokeWidth={1.5} className="text-[#7a8296]" />
              Skill tag IDs
            </label>
            {isEditing ? (
              <input
                type="text"
                value={editConfig.skillTagIds || ""}
                onChange={(e) => updateConfig("skillTagIds", e.target.value)}
                placeholder="17000, 139914, 521303"
                className="w-full bg-[#0d1018] border border-white/[0.08] rounded-lg px-3 py-2 text-xs text-[#eef0f5] placeholder-[#7a8296] focus:outline-none focus:border-blue-500/60 font-mono"
              />
            ) : (
              <div className="text-xs font-mono text-[#eef0f5] bg-[#0d1018] px-3 py-2 rounded-lg border border-white/[0.07] truncate" title={config.skillTagIds}>
                {config.skillTagIds || <span className="text-[#7a8296] font-sans">Not set</span>}
              </div>
            )}
            <span className="text-[11px] text-[#7a8296]">e.g. React, Node.js, TypeScript</span>
          </div>

          {/* Location Tag IDs */}
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-[#a3a9b8] flex items-center gap-1.5">
              <MapPin size={12} strokeWidth={1.5} className="text-[#7a8296]" />
              Location tag IDs
            </label>
            {isEditing ? (
              <input
                type="text"
                value={editConfig.locationTagIds || ""}
                onChange={(e) => updateConfig("locationTagIds", e.target.value)}
                placeholder="1688"
                className="w-full bg-[#0d1018] border border-white/[0.08] rounded-lg px-3 py-2 text-xs text-[#eef0f5] placeholder-[#7a8296] focus:outline-none focus:border-blue-500/60 font-mono"
              />
            ) : (
              <div className="text-xs font-mono text-[#eef0f5] bg-[#0d1018] px-3 py-2 rounded-lg border border-white/[0.07] truncate" title={config.locationTagIds}>
                {config.locationTagIds || <span className="text-[#7a8296] font-sans">Not set</span>}
              </div>
            )}
            <span className="text-[11px] text-[#7a8296]">From GraphQL network payload</span>
          </div>

          {/* Remote Company Location Tag IDs */}
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-[#a3a9b8] flex items-center gap-1.5">
              <Hash size={12} strokeWidth={1.5} className="text-[#7a8296]" />
              Remote location tags
            </label>
            {isEditing ? (
              <input
                type="text"
                value={editConfig.remoteCompanyLocationTagIds || ""}
                onChange={(e) => updateConfig("remoteCompanyLocationTagIds", e.target.value)}
                placeholder="1688, 1782, 2069"
                className="w-full bg-[#0d1018] border border-white/[0.08] rounded-lg px-3 py-2 text-xs text-[#eef0f5] placeholder-[#7a8296] focus:outline-none focus:border-blue-500/60 font-mono"
              />
            ) : (
              <div className="text-xs font-mono text-[#eef0f5] bg-[#0d1018] px-3 py-2 rounded-lg border border-white/[0.07] truncate" title={config.remoteCompanyLocationTagIds}>
                {config.remoteCompanyLocationTagIds || <span className="text-[#7a8296] font-sans">Not set</span>}
              </div>
            )}
            <span className="text-[11px] text-[#7a8296]">For remote company regions</span>
          </div>
        </div>

        {/* Experience, Work Mode, Job Type, Max Jobs */}
        <div className="grid grid-cols-[repeat(auto-fit,minmax(11rem,1fr))] gap-4 pt-2">
          {/* Experience Range */}
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-[#a3a9b8] flex items-center gap-1.5">
              <Calendar size={12} strokeWidth={1.5} className="text-[#7a8296]" />
              Experience (years)
            </label>
            {isEditing ? (
              <div className="flex gap-2">
                <input
                  type="number"
                  min="0"
                  max="20"
                  value={editConfig.yearsExperienceMin || ""}
                  onChange={(e) => updateConfig("yearsExperienceMin", e.target.value)}
                  placeholder="Min"
                  className="w-1/2 bg-[#0d1018] border border-white/[0.08] rounded-lg px-3 py-2 text-xs text-[#eef0f5] focus:outline-none focus:border-blue-500/60 tabular-nums"
                />
                <input
                  type="number"
                  min="0"
                  max="20"
                  value={editConfig.yearsExperienceMax || ""}
                  onChange={(e) => updateConfig("yearsExperienceMax", e.target.value)}
                  placeholder="Max"
                  className="w-1/2 bg-[#0d1018] border border-white/[0.08] rounded-lg px-3 py-2 text-xs text-[#eef0f5] focus:outline-none focus:border-blue-500/60 tabular-nums"
                />
              </div>
            ) : (
              <div className="text-xs font-medium text-[#eef0f5] font-mono tabular-nums bg-[#0d1018] px-3 py-2 rounded-lg border border-white/[0.07]">
                {config.yearsExperienceMin || "0"} &ndash; {config.yearsExperienceMax || "Any"} years
              </div>
            )}
          </div>

          {/* Work Mode */}
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-[#a3a9b8] block">Work mode</label>
            {isEditing ? (
              <DarkSelect
                options={WORK_MODE_OPTIONS}
                value={editConfig.workMode || "remote"}
                onChange={(val) => updateConfig("workMode", val)}
                accentColor="rose"
              />
            ) : (
              <div className="text-xs font-medium text-[#eef0f5] bg-[#0d1018] px-3 py-2 rounded-lg border border-white/[0.07]">
                {WORK_MODE_OPTIONS.find(o => o.value === (config.workMode || "remote"))?.label || "Remote Only"}
              </div>
            )}
          </div>

          {/* Job Types */}
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-[#a3a9b8] block">Job type</label>
            {isEditing ? (
              <DarkSelect
                options={JOB_TYPE_OPTIONS}
                value={editConfig.jobTypes || "full_time"}
                onChange={(val) => updateConfig("jobTypes", val)}
                accentColor="rose"
              />
            ) : (
              <div className="text-xs font-medium text-[#eef0f5] bg-[#0d1018] px-3 py-2 rounded-lg border border-white/[0.07]">
                {JOB_TYPE_OPTIONS.find(o => o.value === (config.jobTypes || "full_time"))?.label || "Full Time"}
              </div>
            )}
          </div>

          {/* Max Jobs */}
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-[#a3a9b8] flex items-center gap-1.5">
              <Layers size={12} strokeWidth={1.5} className="text-[#7a8296]" />
              Max jobs to scrape
            </label>
            {isEditing ? (
              <input
                type="number"
                min="10"
                max="100"
                step="10"
                value={editConfig.maxJobs ?? DEFAULT_MAX_JOBS}
                onChange={(e) => updateConfig("maxJobs", parseInt(e.target.value) || DEFAULT_MAX_JOBS)}
                className="w-full bg-[#0d1018] border border-white/[0.08] rounded-lg px-3 py-2 text-xs text-[#eef0f5] focus:outline-none focus:border-blue-500/60 tabular-nums"
              />
            ) : (
              <div className="text-xs font-medium text-[#eef0f5] font-mono tabular-nums bg-[#0d1018] px-3 py-2 rounded-lg border border-white/[0.07]">
                {config.maxJobs ?? DEFAULT_MAX_JOBS} jobs / run
              </div>
            )}
          </div>
        </div>

        {/* Salary & LLM Model */}
        <div className="grid grid-cols-[repeat(auto-fit,minmax(11rem,1fr))] gap-4 pt-2">
          {/* Salary Range */}
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-[#a3a9b8] flex items-center gap-1.5">
              <DollarSign size={12} strokeWidth={1.5} className="text-[#7a8296]" />
              Salary range (USD)
            </label>
            {isEditing ? (
              <div className="flex gap-2">
                <input
                  type="text"
                  value={editConfig.salaryMin || ""}
                  onChange={(e) => updateConfig("salaryMin", e.target.value)}
                  placeholder="Min"
                  className="w-1/2 bg-[#0d1018] border border-white/[0.08] rounded-lg px-3 py-2 text-xs text-[#eef0f5] focus:outline-none focus:border-blue-500/60 tabular-nums"
                />
                <input
                  type="text"
                  value={editConfig.salaryMax || ""}
                  onChange={(e) => updateConfig("salaryMax", e.target.value)}
                  placeholder="Max"
                  className="w-1/2 bg-[#0d1018] border border-white/[0.08] rounded-lg px-3 py-2 text-xs text-[#eef0f5] focus:outline-none focus:border-blue-500/60 tabular-nums"
                />
              </div>
            ) : (
              <div className="text-xs font-medium text-emerald-400 font-mono tabular-nums bg-[#0d1018] px-3 py-2 rounded-lg border border-white/[0.07]">
                {config.salaryMin || config.salaryMax
                  ? `$${config.salaryMin || "Any"} - $${config.salaryMax || "Any"}`
                  : <span className="text-[#7a8296] font-sans">No salary filter</span>}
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
                accentColor="rose"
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

        {/* GraphQL Auth Tokens (collapsible advanced section) */}
        <details className="pt-3 border-t border-white/[0.06]">
          <summary className="text-xs font-medium text-[#a3a9b8] cursor-pointer hover:text-[#eef0f5] transition-colors py-1">
            Advanced: GraphQL auth tokens (optional)
          </summary>
          <div className="grid grid-cols-[repeat(auto-fit,minmax(11rem,1fr))] gap-4 pt-3">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[#a3a9b8] block">Apollo signature</label>
              {isEditing ? (
                <input
                  type="text"
                  value={editConfig.apolloSignature || ""}
                  onChange={(e) => updateConfig("apolloSignature", e.target.value)}
                  placeholder="From x-apollo-signature header"
                  className="w-full bg-[#0d1018] border border-white/[0.08] rounded-lg px-3 py-2 text-xs text-[#eef0f5] placeholder-[#7a8296] focus:outline-none focus:border-blue-500/60 font-mono"
                />
              ) : (
                <div className="text-xs font-mono text-[#a3a9b8] bg-[#0d1018] px-3 py-2 rounded-lg border border-white/[0.07] truncate">
                  {config.apolloSignature || <span className="text-[#7a8296] font-sans">Not set (uses default)</span>}
                </div>
              )}
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[#a3a9b8] block">WF CFP token</label>
              {isEditing ? (
                <input
                  type="text"
                  value={editConfig.wfCfp || ""}
                  onChange={(e) => updateConfig("wfCfp", e.target.value)}
                  placeholder="From x-wf-cfp header"
                  className="w-full bg-[#0d1018] border border-white/[0.08] rounded-lg px-3 py-2 text-xs text-[#eef0f5] placeholder-[#7a8296] focus:outline-none focus:border-blue-500/60 font-mono"
                />
              ) : (
                <div className="text-xs font-mono text-[#a3a9b8] bg-[#0d1018] px-3 py-2 rounded-lg border border-white/[0.07] truncate">
                  {config.wfCfp || <span className="text-[#7a8296] font-sans">Not set (uses default)</span>}
                </div>
              )}
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[#a3a9b8] block">Operation ID</label>
              {isEditing ? (
                <input
                  type="text"
                  value={editConfig.operationId || ""}
                  onChange={(e) => updateConfig("operationId", e.target.value)}
                  placeholder="tfe/... (persisted query hash)"
                  className="w-full bg-[#0d1018] border border-white/[0.08] rounded-lg px-3 py-2 text-xs text-[#eef0f5] placeholder-[#7a8296] focus:outline-none focus:border-blue-500/60 font-mono"
                />
              ) : (
                <div className="text-xs font-mono text-[#a3a9b8] bg-[#0d1018] px-3 py-2 rounded-lg border border-white/[0.07] truncate">
                  {config.operationId || <span className="text-[#7a8296] font-sans">Not set (uses default)</span>}
                </div>
              )}
            </div>
          </div>
        </details>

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
              placeholder="e.g. Prioritize early-stage startup roles with React/Next.js stack"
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
