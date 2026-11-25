"use client";

import ConfigCardHeader from "./ConfigCardHeader";
import { useState, useEffect } from "react";
import { Settings2, Save, X, Rocket, Sparkles, Briefcase, MapPin, Calendar, DollarSign, Bot, Layers, Tag, Hash } from "lucide-react";
import toast from "react-hot-toast";
import { useGetWellfoundConfigQuery, useUpdateWellfoundConfigMutation, WellfoundConfigData } from "@/lib/store/api/configsApi";
import DarkSelect, { LLM_MODEL_OPTIONS } from "./DarkSelect";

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

export default function WellfoundConfigurator() {
  const { data: fetchedConfig, isLoading } = useGetWellfoundConfigQuery();
  const [updateWellfoundConfig, { isLoading: isSaving }] = useUpdateWellfoundConfigMutation();

  const [config, setConfig] = useState<WellfoundConfigData>({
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
  });

  const [isEditing, setIsEditing] = useState(false);
  const [editConfig, setEditConfig] = useState<WellfoundConfigData>(config);

  useEffect(() => {
    if (fetchedConfig) {
      setConfig(fetchedConfig);
      setEditConfig(fetchedConfig);
    }
  }, [fetchedConfig]);

  const handleSave = async () => {
    try {
      await updateWellfoundConfig(editConfig).unwrap();
      setConfig(editConfig);
      setIsEditing(false);
      toast.success("Wellfound configuration saved!");
    } catch (error: any) {
      toast.error(error?.data?.error || "Failed to save configuration.");
    }
  };

  const handleCancel = () => {
    setEditConfig(config);
    setIsEditing(false);
  };

  const selectedModel = LLM_MODEL_OPTIONS.find(
    (o) => o.value === ((isEditing ? editConfig.llmModel : config.llmModel) || "openai/gpt-oss-120b")
  );

  const updateConfig = (field: keyof WellfoundConfigData, value: any) => {
    setEditConfig(prev => ({ ...prev, [field]: value }));
  };

  if (isLoading) {
    return (
      <div className="p-6 bg-slate-900/80 rounded-3xl border border-slate-800 text-slate-400 text-xs font-mono animate-pulse">
        Loading Wellfound Configuration...
      </div>
    );
  }

  return (
    <div className="bg-slate-900/80 border border-slate-800/80 rounded-3xl p-6 shadow-xl space-y-6">
      <ConfigCardHeader
        icon={<Rocket size={20} />}
        iconClassName="bg-rose-500/10 border-rose-500/20 text-rose-400"
        title="Wellfound (AngelList) Config"
        badge={<span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-rose-500/10 text-rose-300 border border-rose-500/20">
            STARTUP JOBS &middot; GRAPHQL API
          </span>}
        description="Search startup jobs on Wellfound using tag IDs for roles, skills, and locations from their GraphQL API."
      >
          {/* isEnabled toggle */}
          <div className="flex items-center gap-2 bg-slate-950 px-3 py-1.5 rounded-full border border-slate-800" title="Enable or disable Wellfound scraper across the application">
            <span className="text-xs font-semibold text-slate-300">
              {config.isEnabled !== false ? "Enabled" : "Disabled"}
            </span>
            <button
              onClick={async () => {
                const nextVal = config.isEnabled === false ? true : false;
                setConfig(prev => ({ ...prev, isEnabled: nextVal }));
                setEditConfig(prev => ({ ...prev, isEnabled: nextVal }));
                try {
                  await updateWellfoundConfig({ ...config, isEnabled: nextVal }).unwrap();
                  toast.success(`Wellfound scraper ${nextVal ? "enabled" : "disabled"}`);
                } catch {
                  toast.error("Failed to update status");
                }
              }}
              className={`w-9 h-5 rounded-full transition-colors relative flex items-center ${config.isEnabled !== false ? 'bg-rose-600' : 'bg-slate-700'}`}
            >
              <div className={`w-3.5 h-3.5 bg-white rounded-full shadow-sm absolute transition-transform ${config.isEnabled !== false ? 'translate-x-4' : 'translate-x-0.5'}`} />
            </button>
          </div>

          {isEditing ? (
            <div className="flex gap-2">
              <button
                onClick={handleCancel}
                disabled={isSaving}
                className="px-3 py-1.5 rounded-xl border border-slate-700 hover:bg-slate-800 text-slate-300 text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer"
              >
                <X size={14} />
                Cancel
              </button>
              <button
                onClick={handleSave}
                disabled={isSaving}
                className="px-4 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold flex items-center gap-1.5 shadow-lg shadow-rose-600/20 transition-all cursor-pointer"
              >
                <Save size={14} />
                {isSaving ? "Saving..." : "Save Config"}
              </button>
            </div>
          ) : (
            <button
              onClick={() => setIsEditing(true)}
              className="px-3 py-1.5 min-h-9 sm:min-h-0 rounded-xl border border-slate-700 hover:bg-slate-800 text-slate-300 text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer"
            >
              <Settings2 size={14} />
              Edit Config
            </button>
          )}
      </ConfigCardHeader>

      <div className="space-y-4">
        {/* Tag IDs Section */}
        <div className="grid grid-cols-[repeat(auto-fit,minmax(11rem,1fr))] gap-4">
          {/* Role Tag IDs */}
          <div className="space-y-1">
            <label className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider flex items-center gap-1">
              <Briefcase size={12} className="text-slate-500" />
              Role Tag IDs
            </label>
            {isEditing ? (
              <input
                type="text"
                value={editConfig.roleTagIds || ""}
                onChange={(e) => updateConfig("roleTagIds", e.target.value)}
                placeholder="151711, 151718"
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:ring-1 focus:ring-rose-500"
              />
            ) : (
              <div className="text-xs font-semibold text-white bg-slate-950 px-3 py-2 rounded-xl border border-slate-800/80 truncate" title={config.roleTagIds}>
                {config.roleTagIds || <span className="text-slate-500 italic font-normal">Not set</span>}
              </div>
            )}
            <span className="text-[10px] text-slate-500">Comma-separated from Wellfound URL</span>
          </div>

          {/* Skill Tag IDs */}
          <div className="space-y-1">
            <label className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider flex items-center gap-1">
              <Tag size={12} className="text-slate-500" />
              Skill Tag IDs
            </label>
            {isEditing ? (
              <input
                type="text"
                value={editConfig.skillTagIds || ""}
                onChange={(e) => updateConfig("skillTagIds", e.target.value)}
                placeholder="17000, 139914, 521303"
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:ring-1 focus:ring-rose-500"
              />
            ) : (
              <div className="text-xs font-semibold text-white bg-slate-950 px-3 py-2 rounded-xl border border-slate-800/80 truncate" title={config.skillTagIds}>
                {config.skillTagIds || <span className="text-slate-500 italic font-normal">Not set</span>}
              </div>
            )}
            <span className="text-[10px] text-slate-500">e.g. React, Node.js, TypeScript</span>
          </div>

          {/* Location Tag IDs */}
          <div className="space-y-1">
            <label className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider flex items-center gap-1">
              <MapPin size={12} className="text-slate-500" />
              Location Tag IDs
            </label>
            {isEditing ? (
              <input
                type="text"
                value={editConfig.locationTagIds || ""}
                onChange={(e) => updateConfig("locationTagIds", e.target.value)}
                placeholder="1688"
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:ring-1 focus:ring-rose-500"
              />
            ) : (
              <div className="text-xs font-semibold text-white bg-slate-950 px-3 py-2 rounded-xl border border-slate-800/80 truncate" title={config.locationTagIds}>
                {config.locationTagIds || <span className="text-slate-500 italic font-normal">Not set</span>}
              </div>
            )}
            <span className="text-[10px] text-slate-500">From network tab GraphQL payload</span>
          </div>

          {/* Remote Company Location Tag IDs */}
          <div className="space-y-1">
            <label className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider flex items-center gap-1">
              <Hash size={12} className="text-slate-500" />
              Remote Location Tags
            </label>
            {isEditing ? (
              <input
                type="text"
                value={editConfig.remoteCompanyLocationTagIds || ""}
                onChange={(e) => updateConfig("remoteCompanyLocationTagIds", e.target.value)}
                placeholder="1688, 1782, 2069"
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:ring-1 focus:ring-rose-500"
              />
            ) : (
              <div className="text-xs font-semibold text-white bg-slate-950 px-3 py-2 rounded-xl border border-slate-800/80 truncate" title={config.remoteCompanyLocationTagIds}>
                {config.remoteCompanyLocationTagIds || <span className="text-slate-500 italic font-normal">Not set</span>}
              </div>
            )}
            <span className="text-[10px] text-slate-500">For remote job company locations</span>
          </div>
        </div>

        {/* Experience, Work Mode, Job Type, Max Jobs */}
        <div className="grid grid-cols-[repeat(auto-fit,minmax(11rem,1fr))] gap-4 pt-2">
          {/* Experience Range */}
          <div className="space-y-1">
            <label className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider flex items-center gap-1">
              <Calendar size={12} className="text-slate-500" />
              Experience (Years)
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
                  className="w-1/2 bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:ring-1 focus:ring-rose-500"
                />
                <input
                  type="number"
                  min="0"
                  max="20"
                  value={editConfig.yearsExperienceMax || ""}
                  onChange={(e) => updateConfig("yearsExperienceMax", e.target.value)}
                  placeholder="Max"
                  className="w-1/2 bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:ring-1 focus:ring-rose-500"
                />
              </div>
            ) : (
              <div className="text-xs font-semibold text-white bg-slate-950 px-3 py-2 rounded-xl border border-slate-800/80">
                {config.yearsExperienceMin || "0"} &ndash; {config.yearsExperienceMax || "Any"} Years
              </div>
            )}
          </div>

          {/* Work Mode */}
          <div className="space-y-1">
            <label className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">Work Mode</label>
            {isEditing ? (
              <DarkSelect
                options={WORK_MODE_OPTIONS}
                value={editConfig.workMode || "remote"}
                onChange={(val) => updateConfig("workMode", val)}
                accentColor="rose"
              />
            ) : (
              <div className="text-xs font-semibold text-white bg-slate-950 px-3 py-2 rounded-xl border border-slate-800/80">
                {WORK_MODE_OPTIONS.find(o => o.value === (config.workMode || "remote"))?.label || "Remote Only"}
              </div>
            )}
          </div>

          {/* Job Types */}
          <div className="space-y-1">
            <label className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">Job Type</label>
            {isEditing ? (
              <DarkSelect
                options={JOB_TYPE_OPTIONS}
                value={editConfig.jobTypes || "full_time"}
                onChange={(val) => updateConfig("jobTypes", val)}
                accentColor="rose"
              />
            ) : (
              <div className="text-xs font-semibold text-white bg-slate-950 px-3 py-2 rounded-xl border border-slate-800/80">
                {JOB_TYPE_OPTIONS.find(o => o.value === (config.jobTypes || "full_time"))?.label || "Full Time"}
              </div>
            )}
          </div>

          {/* Max Jobs */}
          <div className="space-y-1">
            <label className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider flex items-center gap-1">
              <Layers size={12} className="text-slate-500" />
              Max Jobs to Scrape
            </label>
            {isEditing ? (
              <input
                type="number"
                min="10"
                max="100"
                step="10"
                value={editConfig.maxJobs ?? DEFAULT_MAX_JOBS}
                onChange={(e) => updateConfig("maxJobs", parseInt(e.target.value) || DEFAULT_MAX_JOBS)}
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:ring-1 focus:ring-rose-500"
              />
            ) : (
              <div className="text-xs font-semibold text-white bg-slate-950 px-3 py-2 rounded-xl border border-slate-800/80">
                {config.maxJobs ?? DEFAULT_MAX_JOBS} jobs / run
              </div>
            )}
          </div>
        </div>

        {/* Salary & LLM Model */}
        <div className="grid grid-cols-[repeat(auto-fit,minmax(11rem,1fr))] gap-4 pt-2">
          {/* Salary Range */}
          <div className="space-y-1">
            <label className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider flex items-center gap-1">
              <DollarSign size={12} className="text-slate-500" />
              Salary Range (USD)
            </label>
            {isEditing ? (
              <div className="flex gap-2">
                <input
                  type="text"
                  value={editConfig.salaryMin || ""}
                  onChange={(e) => updateConfig("salaryMin", e.target.value)}
                  placeholder="Min"
                  className="w-1/2 bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:ring-1 focus:ring-rose-500"
                />
                <input
                  type="text"
                  value={editConfig.salaryMax || ""}
                  onChange={(e) => updateConfig("salaryMax", e.target.value)}
                  placeholder="Max"
                  className="w-1/2 bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:ring-1 focus:ring-rose-500"
                />
              </div>
            ) : (
              <div className="text-xs font-semibold text-emerald-400 bg-slate-950 px-3 py-2 rounded-xl border border-slate-800/80">
                {config.salaryMin || config.salaryMax
                  ? `$${config.salaryMin || "Any"} - $${config.salaryMax || "Any"}`
                  : <span className="text-slate-500 font-normal">No salary filter</span>}
              </div>
            )}
          </div>

          {/* AI LLM Model */}
          <div className="space-y-1">
            <label className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider flex items-center gap-1">
              <Bot size={12} className="text-slate-500" />
              Fast LLM Qualification Model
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
              <div className="text-xs font-semibold text-indigo-300 bg-slate-950 px-3 py-2 rounded-xl border border-slate-800/80">
                {selectedModel?.label || config.llmModel || "openai/gpt-oss-120b"}
              </div>
            )}
            <span className={`text-[10px] leading-snug block ${selectedModel?.isDisabled ? "text-rose-400" : "text-slate-500"}`}>
              {selectedModel?.description || "If this model is rate limited, the other Groq models are used automatically."}
            </span>
          </div>
        </div>

        {/* GraphQL Auth Tokens (collapsible advanced section) */}
        <details className="pt-2 border-t border-slate-800/60">
          <summary className="text-xs font-bold text-slate-400 cursor-pointer hover:text-slate-200 transition-colors py-1">
            Advanced: GraphQL Auth Tokens (optional)
          </summary>
          <div className="grid grid-cols-[repeat(auto-fit,minmax(11rem,1fr))] gap-4 pt-3">
            <div className="space-y-1">
              <label className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">Apollo Signature</label>
              {isEditing ? (
                <input
                  type="text"
                  value={editConfig.apolloSignature || ""}
                  onChange={(e) => updateConfig("apolloSignature", e.target.value)}
                  placeholder="From x-apollo-signature header"
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:ring-1 focus:ring-rose-500 font-mono"
                />
              ) : (
                <div className="text-xs font-mono text-slate-400 bg-slate-950 px-3 py-2 rounded-xl border border-slate-800/80 truncate">
                  {config.apolloSignature || <span className="text-slate-600 italic">Not set (uses default)</span>}
                </div>
              )}
            </div>

            <div className="space-y-1">
              <label className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">WF CFP Token</label>
              {isEditing ? (
                <input
                  type="text"
                  value={editConfig.wfCfp || ""}
                  onChange={(e) => updateConfig("wfCfp", e.target.value)}
                  placeholder="From x-wf-cfp header"
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:ring-1 focus:ring-rose-500 font-mono"
                />
              ) : (
                <div className="text-xs font-mono text-slate-400 bg-slate-950 px-3 py-2 rounded-xl border border-slate-800/80 truncate">
                  {config.wfCfp || <span className="text-slate-600 italic">Not set (uses default)</span>}
                </div>
              )}
            </div>

            <div className="space-y-1">
              <label className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">Operation ID</label>
              {isEditing ? (
                <input
                  type="text"
                  value={editConfig.operationId || ""}
                  onChange={(e) => updateConfig("operationId", e.target.value)}
                  placeholder="tfe/... (persisted query hash)"
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:ring-1 focus:ring-rose-500 font-mono"
                />
              ) : (
                <div className="text-xs font-mono text-slate-400 bg-slate-950 px-3 py-2 rounded-xl border border-slate-800/80 truncate">
                  {config.operationId || <span className="text-slate-600 italic">Not set (uses default)</span>}
                </div>
              )}
            </div>
          </div>
        </details>

        {/* AI Custom Filtering Instructions & Min Score */}
        <div className="space-y-2 pt-2 border-t border-slate-800/60">
          <div className="flex flex-wrap gap-2 items-center justify-between">
            <label className="text-xs font-bold text-indigo-400 flex items-center gap-1.5">
              <Sparkles size={13} />
              AI Pre-Filter & Qualification Instructions (Tier 2 Evaluation)
            </label>
            <div className="flex items-center gap-2">
              <span className="text-[11px] text-slate-400">Min Qualification Score:</span>
              {isEditing ? (
                <input
                  type="number"
                  min="0"
                  max="100"
                  value={editConfig.minScore || 75}
                  onChange={(e) => updateConfig("minScore", parseInt(e.target.value) || 0)}
                  className="w-16 bg-slate-950 border border-slate-800 rounded-lg px-2 py-1 text-xs text-white text-center focus:outline-none focus:ring-1 focus:ring-rose-500"
                />
              ) : (
                <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-indigo-500/10 text-indigo-300 border border-indigo-500/20 font-mono">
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
              placeholder="e.g. Prioritize early-stage startup roles with React/Next.js stack. Ignore roles requiring 5+ years or senior/staff level only."
              className="w-full bg-slate-950 border border-slate-800 rounded-xl p-3 text-xs text-white placeholder-slate-500 focus:outline-none focus:ring-1 focus:ring-rose-500 leading-relaxed font-sans"
            />
          ) : (
            <div className="text-xs text-slate-300 bg-slate-950/80 p-3 rounded-xl border border-slate-800/80 leading-relaxed">
              {config.customInstructions || "No custom AI filtering instructions specified."}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
