"use client";

import ConfigCardHeader from "./ConfigCardHeader";
import React, { useState, useEffect } from "react";
import { Settings2, Save, X, Plus, Trash2, MapPin, Bot, Sliders, Layers } from "lucide-react";
import toast from "react-hot-toast";
import DarkSelect, { LLM_MODEL_OPTIONS } from "./DarkSelect";
import {
  useGetLinkedinConfigQuery,
  useUpdateLinkedinConfigMutation,
  LinkedInSearchTarget,
  LinkedinConfigData,
} from "@/lib/store/api/configsApi";

const CURRENCY_OPTIONS = [
  { value: "INR", label: "INR (₹)" },
  { value: "USD", label: "USD ($)" },
];

const PERIOD_OPTIONS = [
  { value: "Monthly", label: "Monthly" },
  { value: "Yearly", label: "Yearly" },
];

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

const DEFAULT_INSTRUCTIONS = "";

const createDefaultTarget = (location = "", role = ""): LinkedInSearchTarget => ({
  location,
  role,
  salaryMin: "",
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
    createDefaultTarget(),
  ]);

  const [isEditing, setIsEditing] = useState(false);
  const [expandedTargets, setExpandedTargets] = useState<Set<number>>(new Set());
  const toggleExpanded = (i: number) =>
    setExpandedTargets((prev) => {
      const next = new Set(prev);
      if (next.has(i)) next.delete(i);
      else next.add(i);
      return next;
    });
  const [editCommon, setEditCommon] = useState(commonConfig);
  const [editTargets, setEditTargets] = useState<LinkedInSearchTarget[]>(targets);

  useEffect(() => {
    if (fetchedConfig) {
      const minScore = typeof fetchedConfig.minScore === "number" ? fetchedConfig.minScore : 80;
      const llmModel = fetchedConfig.llmModel || "openai/gpt-oss-120b";

      let initialTargets: LinkedInSearchTarget[] = [];
      if (Array.isArray(fetchedConfig.searches) && fetchedConfig.searches.length > 0) {
        initialTargets = fetchedConfig.searches.map((s) => ({
          location: s.location || "",
          role: s.role || "",
          salaryMin: s.salaryMin || "",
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
            location: fetchedConfig.location || "",
            role: fetchedConfig.role || "",
            salaryMin: fetchedConfig.salaryMin || "",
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
      createDefaultTarget("", prev[0]?.role || ""),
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
      <ConfigCardHeader
        icon={<Settings2 size={22} />}
        iconClassName="bg-indigo-500/10 border-indigo-500/20 text-indigo-400"
        title="LinkedIn Multi-Search & AI Rules"
        badge={<span className="px-2.5 py-0.5 rounded-full bg-indigo-500/10 border border-indigo-500/20 text-indigo-300 text-[10px] font-semibold uppercase tracking-wider whitespace-nowrap">
            {targets.length} {targets.length === 1 ? "Location" : "Locations"}
          </span>}
        description="Configure search targets across 2–3+ locations. The scraper visits all pages per location before moving to the next."
      >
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
              title="Edit rules and locations"
              aria-label="Edit rules and locations"
              className="px-4 py-2 min-h-9 sm:min-h-0 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 rounded-full font-semibold text-xs transition-all active:scale-95"
            >
              Edit Rules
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
      </ConfigCardHeader>

      {/* Common AI Evaluation Settings */}
      <div className="bg-slate-950/50 border border-slate-800/80 rounded-2xl p-4">
        <div className="flex items-center gap-2 mb-3">
          <Sliders size={16} className="text-indigo-400" />
          <h3 className="text-xs font-bold text-slate-200 uppercase tracking-wider">Common AI Evaluation Settings</h3>
        </div>

        {!isEditing ? (
          <div className="flex flex-wrap gap-2">
            <div className="flex-1 min-w-[9rem] border border-slate-800/60 px-3 py-2 rounded-xl bg-slate-900/60">
              <p className="text-[10px] font-semibold text-slate-500 uppercase tracking-wider">Min Score</p>
              <p className="font-bold text-emerald-400 text-sm">{commonConfig.minScore} / 100</p>
            </div>
            <div className="flex-1 min-w-[9rem] border border-slate-800/60 px-3 py-2 rounded-xl bg-slate-900/60 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[10px] font-semibold text-slate-500 uppercase tracking-wider">Common AI Model</p>
                <p className="font-bold text-cyan-300 text-sm truncate" title={commonConfig.llmModel}>{commonConfig.llmModel}</p>
              </div>
              <Bot size={16} className="text-cyan-400/60 shrink-0" />
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-[repeat(auto-fit,minmax(11rem,1fr))] gap-4">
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
              <DarkSelect
                options={LLM_MODEL_OPTIONS}
                value={editCommon.llmModel}
                onChange={(val) => setEditCommon((prev) => ({ ...prev, llmModel: val }))}
                accentColor="indigo"
                isSearchable
              />
            </div>
          </div>
        )}
      </div>

      {/* Search Targets List */}
      <div className="space-y-4">
        <div className="flex flex-wrap gap-2 justify-between items-center">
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
          <div className="grid grid-cols-1 gap-2.5">
            {targets.map((target, idx) => {
              const badges = getWorkModeBadges(target.workMode);
              const sym = target.salaryCurrency === "INR" ? "₹" : "$";
              const salary = target.salaryMin ? `${sym}${parseInt(target.salaryMin || "0").toLocaleString()} / ${target.salaryPeriod}` : "";
              const modelDiffers = !!target.llmModel && target.llmModel !== commonConfig.llmModel;
              const instr = (target.customInstructions || "").trim();
              const showInstr = !!instr && instr !== DEFAULT_INSTRUCTIONS;
              const open = expandedTargets.has(idx);
              return (
                <div
                  key={idx}
                  className="border border-slate-800/80 rounded-2xl bg-slate-950/60 px-3.5 py-3 space-y-2 hover:border-slate-700/80 transition-colors min-w-0"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="w-6 h-6 shrink-0 rounded-full bg-indigo-500/20 text-indigo-300 border border-indigo-500/30 text-xs font-bold flex items-center justify-center">
                      {idx + 1}
                    </span>
                    <h4 className="font-bold text-white text-sm truncate min-w-0 flex-1" title={target.role}>
                      {target.role || <span className="text-slate-500 italic font-normal">Role not set</span>}
                    </h4>
                    <span className="flex items-center gap-1 text-xs font-semibold text-slate-200 min-w-0 max-w-[45%]" title={target.location}>
                      <MapPin size={13} className="text-slate-400 shrink-0" />
                      <span className="truncate">{target.location || <span className="text-slate-500 italic font-normal">Not set</span>}</span>
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                    {badges.map((b, bi) => (
                      <span key={bi} className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${b.badgeColor}`}>
                        {b.label}
                      </span>
                    ))}
                    {salary && (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold border bg-emerald-500/10 text-emerald-400 border-emerald-500/20 max-w-full truncate" title={`Min salary ${salary}`}>
                        {salary}
                      </span>
                    )}
                    {modelDiffers && (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold border bg-cyan-500/10 text-cyan-300 border-cyan-500/20 max-w-full truncate" title={`AI model ${target.llmModel}`}>
                        {target.llmModel}
                      </span>
                    )}
                  </div>

                  {showInstr && (
                    <div className="flex items-start gap-2 min-w-0">
                      <p
                        className={`flex-1 min-w-0 text-[11px] text-slate-400 italic ${open ? "whitespace-pre-wrap break-words" : "truncate"}`}
                        title={instr}
                      >
                        {instr}
                      </p>
                      <button
                        type="button"
                        onClick={() => toggleExpanded(idx)}
                        className="shrink-0 text-[10px] font-semibold text-indigo-400 hover:text-indigo-300"
                      >
                        {open ? "less" : "more"}
                      </button>
                    </div>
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
                  <div className="flex flex-wrap gap-2 items-center justify-between border-b border-slate-800 pb-3">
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

                  <div className="grid grid-cols-[repeat(auto-fit,minmax(11rem,1fr))] gap-4">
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
                      <DarkSelect
                        isMulti
                        instanceId={`work-mode-select-${idx}`}
                        options={WORK_MODE_OPTIONS}
                        value={selectValue}
                        onChange={(selectedValues: string[]) => updateTargetField(idx, "workMode", selectedValues)}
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
                        <div className="w-1/3">
                          <DarkSelect
                            options={CURRENCY_OPTIONS}
                            value={target.salaryCurrency || "INR"}
                            onChange={(val) => updateTargetField(idx, "salaryCurrency", val)}
                            accentColor="indigo"
                            compact
                          />
                        </div>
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
                        <DarkSelect
                          options={PERIOD_OPTIONS}
                          value={target.salaryPeriod || "Monthly"}
                          onChange={(val) => updateTargetField(idx, "salaryPeriod", val)}
                          accentColor="indigo"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-bold uppercase tracking-wider text-slate-400 mb-1">
                          AI LLM Model
                        </label>
                        <DarkSelect
                          options={LLM_MODEL_OPTIONS}
                          value={target.llmModel || editCommon.llmModel}
                          onChange={(val) => updateTargetField(idx, "llmModel", val)}
                          accentColor="indigo"
                          isSearchable
                        />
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


