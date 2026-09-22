"use client";

import React, { useState, useEffect } from "react";
import { Settings2, Save, X, Plus, Trash2, MapPin, Briefcase, DollarSign, Bot, Sliders, Layers } from "lucide-react";
import toast from "react-hot-toast";
import Select, { StylesConfig } from "react-select";
import {
  useGetLinkedinConfigQuery,
  useUpdateLinkedinConfigMutation,
  LinkedInSearchTarget,
  LinkedinConfigData,
} from "@/lib/store/api/configsApi";

interface WorkModeOption {
  value: string;
  label: string;
  badgeColor: string;
}

const WORK_MODE_OPTIONS: WorkModeOption[] = [
  { value: "1", label: "On-site", badgeColor: "bg-blue-500/10 text-blue-400 border-blue-500/20" },
  { value: "2", label: "Remote", badgeColor: "bg-emerald-500/10 text-emerald-400 border-emerald-500/20" },
  { value: "3", label: "Hybrid", badgeColor: "bg-purple-500/10 text-purple-400 border-purple-500/20" },
];

const customSelectStyles: StylesConfig<WorkModeOption, true> = {
  control: (base, state) => ({
    ...base,
    backgroundColor: "#020617", // slate-950
    borderColor: state.isFocused ? "#6366f1" : "#1e293b", // indigo-500 or slate-800
    borderRadius: "1rem", // rounded-2xl
    padding: "2px 6px",
    boxShadow: state.isFocused ? "0 0 0 2px rgba(99, 102, 241, 0.2)" : "none",
    "&:hover": {
      borderColor: state.isFocused ? "#6366f1" : "#334155",
    },
    minHeight: "42px",
    fontSize: "0.75rem",
  }),
  menu: (base) => ({
    ...base,
    backgroundColor: "#0f172a", // slate-900
    border: "1px solid #1e293b",
    borderRadius: "1rem",
    overflow: "hidden",
    zIndex: 50,
    boxShadow: "0 20px 25px -5px rgba(0, 0, 0, 0.5), 0 8px 10px -6px rgba(0, 0, 0, 0.5)",
  }),
  option: (base, state) => ({
    ...base,
    backgroundColor: state.isSelected
      ? "#4f46e5"
      : state.isFocused
        ? "#1e293b"
        : "#0f172a",
    color: state.isSelected ? "#ffffff" : "#cbd5e1",
    fontSize: "0.75rem",
    fontWeight: 500,
    cursor: "pointer",
    padding: "8px 14px",
    "&:active": {
      backgroundColor: "#4338ca",
    },
  }),
  multiValue: (base) => ({
    ...base,
    backgroundColor: "rgba(99, 102, 241, 0.15)",
    border: "1px solid rgba(99, 102, 241, 0.3)",
    borderRadius: "0.5rem",
    padding: "1px 4px",
  }),
  multiValueLabel: (base) => ({
    ...base,
    color: "#e0e7ff",
    fontSize: "0.7rem",
    fontWeight: 600,
  }),
  multiValueRemove: (base) => ({
    ...base,
    color: "#a5b4fc",
    borderRadius: "0.375rem",
    "&:hover": {
      backgroundColor: "rgba(239, 68, 68, 0.2)",
      color: "#f87171",
    },
  }),
  placeholder: (base) => ({
    ...base,
    color: "#64748b",
    fontSize: "0.75rem",
  }),
  input: (base) => ({
    ...base,
    color: "#f1f5f9",
    fontSize: "0.75rem",
  }),
};

const createDefaultTarget = (location = "Remote", role = "Full Stack Developer"): LinkedInSearchTarget => ({
  location,
  role,
  salaryMin: "100000",
  salaryCurrency: "INR",
  salaryPeriod: "Monthly",
  workMode: ["2"], // Remote by default
  llmModel: "openai/gpt-oss-120b",
  customInstructions: "",
});

export default function LinkedInConfigurator() {
  const { data: fetchedConfig, isLoading } = useGetLinkedinConfigQuery();
  const [updateLinkedinConfig, { isLoading: isSaving }] = useUpdateLinkedinConfigMutation();

  const [commonConfig, setCommonConfig] = useState<{ minScore: number; llmModel: string }>({
    minScore: 80,
    llmModel: "openai/gpt-oss-120b",
  });

  const [targets, setTargets] = useState<LinkedInSearchTarget[]>([
    createDefaultTarget("Gurugram", "Full Stack Developer"),
  ]);

  const [isEditing, setIsEditing] = useState(false);
  const [editCommon, setEditCommon] = useState(commonConfig);
  const [editTargets, setEditTargets] = useState<LinkedInSearchTarget[]>(targets);

  useEffect(() => {
    if (fetchedConfig) {
      const minScore = typeof fetchedConfig.minScore === "number" ? fetchedConfig.minScore : 80;
      const llmModel = fetchedConfig.llmModel || "openai/gpt-oss-120b";

      let initialTargets: LinkedInSearchTarget[] = [];
      if (Array.isArray(fetchedConfig.searches) && fetchedConfig.searches.length > 0) {
        initialTargets = fetchedConfig.searches.map((s) => ({
          location: s.location || "Remote",
          role: s.role || "Full Stack Developer",
          salaryMin: s.salaryMin || "100000",
          salaryCurrency: s.salaryCurrency || "INR",
          salaryPeriod: s.salaryPeriod || "Monthly",
          workMode: Array.isArray(s.workMode) && s.workMode.length > 0 ? s.workMode : ["2"],
          llmModel: s.llmModel || llmModel,
          customInstructions: s.customInstructions || "",
        }));
      } else {
        // Fallback from legacy root fields
        initialTargets = [
          {
            location: fetchedConfig.location || "Remote",
            role: fetchedConfig.role || "Full Stack Developer",
            salaryMin: fetchedConfig.salaryMin || "100000",
            salaryCurrency: fetchedConfig.salaryCurrency || "INR",
            salaryPeriod: fetchedConfig.salaryPeriod || "Monthly",
            workMode: typeof fetchedConfig.workMode === "string" ? [fetchedConfig.workMode] : ["2"],
            llmModel: fetchedConfig.llmModel || llmModel,
            customInstructions: fetchedConfig.customInstructions || "",
          },
        ];
      }

      setCommonConfig({ minScore, llmModel });
      setTargets(initialTargets);
      setEditCommon({ minScore, llmModel });
      setEditTargets(initialTargets);
    }
  }, [fetchedConfig]);

  const handleSave = async () => {
    if (editTargets.length === 0) {
      toast.error("At least one search target is required.");
      return;
    }

    const payload: Partial<LinkedinConfigData> = {
      minScore: editCommon.minScore,
      llmModel: editCommon.llmModel,
      searches: editTargets,
    };

    try {
      await updateLinkedinConfig(payload as any).unwrap();
      setCommonConfig(editCommon);
      setTargets(editTargets);
      setIsEditing(false);
      toast.success("LinkedIn configuration & multi-location rules saved!");
    } catch (error: any) {
      toast.error(error?.data?.error || "Failed to save configuration.");
    }
  };

  const handleCancel = () => {
    setEditCommon(commonConfig);
    setEditTargets(targets);
    setIsEditing(false);
  };

  const addTarget = () => {
    setEditTargets((prev) => [
      ...prev,
      createDefaultTarget(`Location ${prev.length + 1}`, prev[0]?.role || "Full Stack Developer"),
    ]);
  };

  const removeTarget = (index: number) => {
    if (editTargets.length <= 1) {
      toast.error("You must have at least one search target.");
      return;
    }
    setEditTargets((prev) => prev.filter((_, i) => i !== index));
  };

  const updateTargetField = (index: number, field: keyof LinkedInSearchTarget, value: any) => {
    setEditTargets((prev) => {
      const updated = [...prev];
      updated[index] = { ...updated[index], [field]: value };
      return updated;
    });
  };

  const getWorkModeBadges = (modes: string[] = []) => {
    if (!modes || modes.length === 0) return [{ label: "Remote", badgeColor: "bg-emerald-500/10 text-emerald-400 border-emerald-500/20" }];
    return modes.map((m) => {
      const match = WORK_MODE_OPTIONS.find((opt) => opt.value === m || opt.label.toLowerCase() === m.toLowerCase());
      return match || { label: m, badgeColor: "bg-slate-800 text-slate-300 border-slate-700" };
    });
  };

  if (isLoading) {
    return (
      <div className="p-6 bg-slate-900/80 rounded-3xl border border-slate-800 text-slate-400 text-xs font-mono">
        Loading LinkedIn Multi-Location Config...
      </div>
    );
  }

  return (
    <div className="bg-slate-900/80 border border-slate-800/80 rounded-3xl p-6 shadow-xl space-y-6">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row justify-between sm:items-center gap-4 border-b border-slate-800 pb-5">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-indigo-500/10 border border-indigo-500/20 text-indigo-400 flex items-center justify-center shadow-inner">
            <Settings2 size={22} />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-lg font-bold text-white tracking-tight">LinkedIn Multi-Search & AI Rules</h2>
              <span className="px-2.5 py-0.5 rounded-full bg-indigo-500/10 border border-indigo-500/20 text-indigo-300 text-[10px] font-semibold uppercase tracking-wider">
                {targets.length} {targets.length === 1 ? "Location" : "Locations"}
              </span>
            </div>
            <p className="text-xs text-slate-400">
              Configure search targets across 2–3+ locations. The scraper visits all pages per location before moving to the next.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3 self-start sm:self-center">
          {/* Enabled Switch */}
          <div className="flex items-center gap-2 bg-slate-950 px-3 py-1.5 rounded-full border border-slate-800" title="Enable or disable LinkedIn scraper in source selection">
            <span className="text-xs font-semibold text-slate-300">
              {fetchedConfig?.isEnabled !== false ? "Enabled" : "Disabled"}
            </span>
            <button
              onClick={async () => {
                const nextVal = fetchedConfig?.isEnabled === false ? true : false;
                try {
                  await updateLinkedinConfig({
                    ...(fetchedConfig || {}),
                    minScore: commonConfig.minScore,
                    llmModel: commonConfig.llmModel,
                    searches: targets,
                    isEnabled: nextVal,
                  } as any).unwrap();
                  toast.success(`LinkedIn scraper ${nextVal ? "enabled" : "disabled"}`);
                } catch {
                  toast.error("Failed to update LinkedIn status");
                }
              }}
              className={`w-9 h-5 rounded-full transition-colors relative flex items-center ${fetchedConfig?.isEnabled !== false ? 'bg-sky-600' : 'bg-slate-700'}`}
            >
              <div className={`w-3.5 h-3.5 bg-white rounded-full shadow-sm absolute transition-transform ${fetchedConfig?.isEnabled !== false ? 'translate-x-4' : 'translate-x-0.5'}`} />
            </button>
          </div>

          {!isEditing ? (
            <button
              onClick={() => setIsEditing(true)}
              className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 rounded-full font-semibold text-xs transition-all active:scale-95"
            >
              Edit Rules & Locations
            </button>
          ) : (
            <div className="flex items-center gap-2">
              <button
                onClick={handleCancel}
                disabled={isSaving}
                className="px-4 py-2 border border-slate-700 hover:bg-slate-800 text-slate-300 rounded-full font-semibold text-xs flex items-center gap-1.5 transition-all"
              >
                <X size={14} /> Cancel
              </button>
              <button
                onClick={handleSave}
                disabled={isSaving}
                className="px-5 py-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded-full font-semibold text-xs flex items-center gap-1.5 uppercase tracking-wider shadow-lg shadow-indigo-600/30 active:scale-95 transition-all"
              >
                <Save size={14} /> {isSaving ? "Saving..." : "Save Rules"}
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Common AI Evaluation Settings */}
      <div className="bg-slate-950/50 border border-slate-800/80 rounded-2xl p-4">
        <div className="flex items-center gap-2 mb-3">
          <Sliders size={16} className="text-indigo-400" />
          <h3 className="text-xs font-bold text-slate-200 uppercase tracking-wider">Common AI Evaluation Settings</h3>
        </div>

        {!isEditing ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="border border-slate-800/60 p-3.5 rounded-xl bg-slate-900/60 flex items-center justify-between">
              <div>
                <p className="text-[10px] font-semibold text-slate-500 uppercase tracking-wider">Min Score Threshold</p>
                <h4 className="font-bold text-emerald-400 text-base mt-0.5">{commonConfig.minScore} / 100</h4>
              </div>
              <span className="text-xs text-slate-500 font-mono">≥ {commonConfig.minScore}% qualifies</span>
            </div>

            <div className="border border-slate-800/60 p-3.5 rounded-xl bg-slate-900/60 flex items-center justify-between">
              <div>
                <p className="text-[10px] font-semibold text-slate-500 uppercase tracking-wider">Common AI Model</p>
                <h4 className="font-bold text-cyan-300 text-base mt-0.5">{commonConfig.llmModel}</h4>
              </div>
              <Bot size={20} className="text-cyan-400/60" />
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-400 mb-1">
                Min Score Threshold (0–100)
              </label>
              <input
                type="number"
                min="0"
                max="100"
                value={editCommon.minScore}
                onChange={(e) => setEditCommon((prev) => ({ ...prev, minScore: parseInt(e.target.value) || 0 }))}
                className="w-full px-4 py-2.5 bg-slate-950 border border-slate-800 rounded-2xl text-slate-100 text-xs focus:ring-2 focus:ring-indigo-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-400 mb-1">
                Common AI Model
              </label>
              <select
                value={editCommon.llmModel}
                onChange={(e) => setEditCommon((prev) => ({ ...prev, llmModel: e.target.value }))}
                className="w-full px-4 py-2.5 bg-slate-950 border border-slate-800 rounded-2xl text-slate-100 text-xs focus:ring-2 focus:ring-indigo-500 focus:outline-none"
              >
                <option value="openai/gpt-oss-120b">OpenAI GPT-OSS 120B (Groq ~500 tps - Recommended)</option>
                <option value="openai/gpt-oss-20b">OpenAI GPT-OSS 20B (Groq ~1000 tps - Ultra Fast)</option>
                <option value="qwen/qwen3.8-27b">Qwen 3.8 27B (Groq ~450 tps)</option>
                <option value="llama-3.1-8b-instant">Llama 3.1 8B (Groq Legacy)</option>
                <option value="llama-3.3-70b-versatile">Llama 3.3 70B (Groq Legacy)</option>
                <option value="llama3.2">Llama 3.2 (Local Ollama)</option>
              </select>
            </div>
          </div>
        )}
      </div>

      {/* Search Targets List */}
      <div className="space-y-4">
        <div className="flex justify-between items-center">
          <div className="flex items-center gap-2">
            <Layers size={16} className="text-indigo-400" />
            <h3 className="text-xs font-bold text-slate-200 uppercase tracking-wider">
              Search Targets ({isEditing ? editTargets.length : targets.length})
            </h3>
          </div>

          {isEditing && (
            <button
              type="button"
              onClick={addTarget}
              className="px-3 py-1.5 bg-indigo-600/20 hover:bg-indigo-600/30 text-indigo-300 border border-indigo-500/30 rounded-full font-semibold text-xs flex items-center gap-1.5 transition-all active:scale-95"
            >
              <Plus size={14} /> Add Location Target
            </button>
          )}
        </div>

        {/* View Mode: Targets Cards */}
        {!isEditing ? (
          <div className="grid grid-cols-1 gap-4">
            {targets.map((target, idx) => {
              const badges = getWorkModeBadges(target.workMode);
              return (
                <div
                  key={idx}
                  className="border border-slate-800/80 rounded-2xl bg-slate-950/60 p-5 space-y-4 hover:border-slate-700/80 transition-colors"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/60 pb-3">
                    <div className="flex items-center gap-2.5">
                      <span className="w-6 h-6 rounded-full bg-indigo-500/20 text-indigo-300 border border-indigo-500/30 text-xs font-bold flex items-center justify-center">
                        {idx + 1}
                      </span>
                      <h4 className="font-bold text-white text-base">{target.role}</h4>
                    </div>

                    <div className="flex items-center gap-1.5">
                      {badges.map((b, bi) => (
                        <span
                          key={bi}
                          className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${b.badgeColor}`}
                        >
                          {b.label}
                        </span>
                      ))}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                    <div className="flex items-center gap-2 p-2.5 rounded-xl bg-slate-900/60 border border-slate-800/40">
                      <MapPin size={16} className="text-slate-400 shrink-0" />
                      <div>
                        <p className="text-[10px] uppercase font-semibold text-slate-500">Location</p>
                        <p className="font-semibold text-slate-200 truncate">{target.location}</p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 p-2.5 rounded-xl bg-slate-900/60 border border-slate-800/40">
                      <DollarSign size={16} className="text-emerald-400 shrink-0" />
                      <div>
                        <p className="text-[10px] uppercase font-semibold text-slate-500">Min Salary</p>
                        <p className="font-semibold text-emerald-400 truncate">
                          {target.salaryCurrency === "INR" ? "₹" : "$"}{parseInt(target.salaryMin || "0").toLocaleString()} / {target.salaryPeriod}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 p-2.5 rounded-xl bg-slate-900/60 border border-slate-800/40">
                      <Bot size={16} className="text-cyan-400 shrink-0" />
                      <div>
                        <p className="text-[10px] uppercase font-semibold text-slate-500">Target AI Model</p>
                        <p className="font-semibold text-cyan-300 truncate">{target.llmModel || commonConfig.llmModel}</p>
                      </div>
                    </div>
                  </div>

                  {target.customInstructions ? (
                    <div className="p-3 bg-slate-900/90 border border-slate-800/80 rounded-xl">
                      <p className="text-[10px] font-semibold text-slate-500 uppercase tracking-wider mb-1">
                        Target Evaluation Instructions
                      </p>
                      <p className="font-mono text-xs text-slate-300 whitespace-pre-wrap leading-relaxed">
                        {target.customInstructions}
                      </p>
                    </div>
                  ) : (
                    <p className="text-[11px] text-slate-500 italic">No custom evaluation instructions for this target.</p>
                  )}
                </div>
              );
            })}
          </div>
        ) : (
          /* Edit Mode: Editable Target Forms */
          <div className="space-y-6">
            {editTargets.map((target, idx) => {
              // Convert target.workMode array into React-Select value
              const selectValue = (target.workMode || []).map((val) => {
                return (
                  WORK_MODE_OPTIONS.find((opt) => opt.value === val || opt.label.toLowerCase() === val.toLowerCase()) || {
                    value: val,
                    label: val,
                    badgeColor: "",
                  }
                );
              });

              return (
                <div
                  key={idx}
                  className="border border-slate-800 rounded-3xl bg-slate-950/90 p-5 space-y-4 shadow-inner relative"
                >
                  <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                    <div className="flex items-center gap-2">
                      <span className="w-6 h-6 rounded-full bg-indigo-600/30 text-indigo-300 border border-indigo-500/40 text-xs font-bold flex items-center justify-center">
                        {idx + 1}
                      </span>
                      <h4 className="font-bold text-white text-sm">
                        Search Target #{idx + 1} {target.location ? `(${target.location})` : ""}
                      </h4>
                    </div>

                    {editTargets.length > 1 && (
                      <button
                        type="button"
                        onClick={() => removeTarget(idx)}
                        className="px-2.5 py-1 text-red-400 hover:text-red-300 hover:bg-red-500/10 rounded-xl text-xs font-semibold flex items-center gap-1 transition-colors"
                      >
                        <Trash2 size={13} /> Remove
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {/* Target Role */}
                    <div>
                      <label className="block text-xs font-bold uppercase tracking-wider text-slate-400 mb-1">
                        Target Role
                      </label>
                      <input
                        type="text"
                        value={target.role}
                        onChange={(e) => updateTargetField(idx, "role", e.target.value)}
                        placeholder="e.g. Full Stack Developer"
                        className="w-full px-4 py-2.5 bg-slate-950 border border-slate-800 rounded-2xl text-slate-100 text-xs focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                      />
                    </div>

                    {/* Location */}
                    <div>
                      <label className="block text-xs font-bold uppercase tracking-wider text-slate-400 mb-1">
                        Location
                      </label>
                      <input
                        type="text"
                        value={target.location}
                        onChange={(e) => updateTargetField(idx, "location", e.target.value)}
                        placeholder="e.g. Gurugram, Bengaluru, or Remote"
                        className="w-full px-4 py-2.5 bg-slate-950 border border-slate-800 rounded-2xl text-slate-100 text-xs focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                      />
                    </div>

                    {/* Work Mode Multi-Select via React-Select */}
                    <div className="col-span-1 md:col-span-2">
                      <label className="block text-xs font-bold uppercase tracking-wider text-slate-400 mb-1">
                        Work Mode (LinkedIn f_WT Filter)
                      </label>
                      <Select<WorkModeOption, true>
                        isMulti
                        instanceId={`work-mode-select-${idx}`}
                        options={WORK_MODE_OPTIONS}
                        value={selectValue}
                        onChange={(selected) => {
                          const selectedValues = (selected || []).map((s) => s.value);
                          updateTargetField(idx, "workMode", selectedValues);
                        }}
                        styles={customSelectStyles}
                        placeholder="Select Work Modes (On-site, Remote, Hybrid)..."
                        closeMenuOnSelect={false}
                      />
                      <p className="text-[11px] text-slate-500 mt-1">
                        Multi-select sets LinkedIn filter: 1 = On-site, 2 = Remote, 3 = Hybrid (encoded as %2C).
                      </p>
                    </div>

                    {/* Minimum Salary */}
                    <div>
                      <label className="block text-xs font-bold uppercase tracking-wider text-slate-400 mb-1">
                        Minimum Salary
                      </label>
                      <div className="flex gap-2">
                        <select
                          value={target.salaryCurrency || "INR"}
                          onChange={(e) => updateTargetField(idx, "salaryCurrency", e.target.value)}
                          className="w-1/3 px-3 py-2.5 bg-slate-950 border border-slate-800 rounded-2xl text-slate-100 text-xs focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                        >
                          <option value="INR">INR (₹)</option>
                          <option value="USD">USD ($)</option>
                        </select>
                        <input
                          type="number"
                          value={target.salaryMin || ""}
                          onChange={(e) => updateTargetField(idx, "salaryMin", e.target.value)}
                          placeholder="e.g. 100000"
                          className="w-2/3 px-4 py-2.5 bg-slate-950 border border-slate-800 rounded-2xl text-slate-100 text-xs focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                        />
                      </div>
                    </div>

                    {/* Salary Period & Model */}
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-xs font-bold uppercase tracking-wider text-slate-400 mb-1">
                          Period
                        </label>
                        <select
                          value={target.salaryPeriod || "Monthly"}
                          onChange={(e) => updateTargetField(idx, "salaryPeriod", e.target.value)}
                          className="w-full px-3 py-2.5 bg-slate-950 border border-slate-800 rounded-2xl text-slate-100 text-xs focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                        >
                          <option value="Monthly">Monthly</option>
                          <option value="Yearly">Yearly</option>
                        </select>
                      </div>

                      <div>
                        <label className="block text-xs font-bold uppercase tracking-wider text-slate-400 mb-1">
                          AI LLM Model
                        </label>
                        <select
                          value={target.llmModel || editCommon.llmModel}
                          onChange={(e) => updateTargetField(idx, "llmModel", e.target.value)}
                          className="w-full px-3 py-2.5 bg-slate-950 border border-slate-800 rounded-2xl text-slate-100 text-xs focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                        >
                          <option value="openai/gpt-oss-120b">OpenAI GPT-OSS 120B (Groq ~500 tps - Recommended)</option>
                          <option value="openai/gpt-oss-20b">OpenAI GPT-OSS 20B (Groq ~1000 tps - Ultra Fast)</option>
                          <option value="qwen/qwen3.8-27b">Qwen 3.8 27B (Groq ~450 tps)</option>
                          <option value="llama-3.1-8b-instant">Llama 3.1 8B (Groq Legacy)</option>
                          <option value="llama-3.3-70b-versatile">Llama 3.3 70B (Groq Legacy)</option>
                          <option value="llama3.2">Llama 3.2 (Local Ollama)</option>
                        </select>
                      </div>
                    </div>

                    {/* Custom Instructions */}
                    <div className="col-span-1 md:col-span-2">
                      <label className="block text-xs font-bold uppercase tracking-wider text-slate-400 mb-1">
                        Custom Evaluation Instructions
                      </label>
                      <textarea
                        value={target.customInstructions || ""}
                        onChange={(e) => updateTargetField(idx, "customInstructions", e.target.value)}
                        className="w-full px-4 py-2.5 bg-slate-950 border border-slate-800 rounded-2xl text-slate-100 text-xs focus:ring-2 focus:ring-indigo-500 focus:outline-none min-h-[85px]"
                        placeholder="e.g. Ignore 4+ years required experience, focus on Next.js, React, Node.js..."
                      />
                    </div>
                  </div>
                </div>
              );
            })}

            <div className="pt-2">
              <button
                type="button"
                onClick={addTarget}
                className="w-full py-3 border-2 border-dashed border-slate-800 hover:border-indigo-500/50 hover:bg-indigo-500/5 text-slate-400 hover:text-indigo-300 rounded-2xl text-xs font-semibold flex items-center justify-center gap-2 transition-all"
              >
                <Plus size={16} /> Add Another Location / Target
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}


