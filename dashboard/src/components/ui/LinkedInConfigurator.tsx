"use client";

import ConfigCardHeader from "./ConfigCardHeader";
import React, { useMemo, useState } from "react";
import { Settings2, Save, X, Plus, Trash2, MapPin, Bot, Sliders, Layers, Loader2 } from "lucide-react";
import toast from "react-hot-toast";
import DarkSelect, { LLM_MODEL_OPTIONS } from "./DarkSelect";
import {
  useGetLinkedinConfigQuery,
  useUpdateLinkedinConfigMutation,
  LinkedInSearchTarget,
  LinkedinConfigData,
} from "@/lib/store/api/configsApi";
import { getApiErrorMessage } from "@/lib/apiError";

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

  const [savedOverride, setSavedOverride] = useState<{
    minScore: number;
    llmModel: string;
    searches: LinkedInSearchTarget[];
    isEnabled?: boolean;
  } | null>(null);

  const resolved = useMemo(() => {
    const source = savedOverride ?? fetchedConfig;
    const minScore = typeof source?.minScore === "number" ? source.minScore : 80;
    const llmModel = source?.llmModel || "openai/gpt-oss-120b";

    let resolvedTargets: LinkedInSearchTarget[] = [createDefaultTarget()];
    if (source) {
      if (Array.isArray(source.searches) && source.searches.length > 0) {
        resolvedTargets = source.searches.map((s) => ({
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
        const legacy = fetchedConfig;
        resolvedTargets = [
          {
            location: legacy?.location || "",
            role: legacy?.role || "",
            salaryMin: legacy?.salaryMin || "",
            salaryCurrency: legacy?.salaryCurrency || "INR",
            salaryPeriod: legacy?.salaryPeriod || "Monthly",
            workMode: typeof legacy?.workMode === "string" ? [legacy.workMode] : ["2"],
            llmModel: legacy?.llmModel || llmModel,
            customInstructions: legacy?.customInstructions || "",
          },
        ];
      }
    }

    const isEnabled = savedOverride?.isEnabled ?? fetchedConfig?.isEnabled;
    return { commonConfig: { minScore, llmModel }, targets: resolvedTargets, isEnabled };
  }, [fetchedConfig, savedOverride]);

  const { commonConfig, targets, isEnabled } = resolved;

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

  const startEditing = () => {
    setEditCommon({ ...commonConfig });
    setEditTargets(targets.map((t) => ({ ...t })));
    setIsEditing(true);
  };

  const handleSave = async () => {
    if (editTargets.length === 0) {
      toast.error("At least one search target is required.");
      return;
    }

    const payload: Partial<LinkedinConfigData> = {
      ...(fetchedConfig || {}),
      minScore: editCommon.minScore,
      llmModel: editCommon.llmModel,
      searches: editTargets,
    };

    try {
      await updateLinkedinConfig(payload as LinkedinConfigData).unwrap();
      setSavedOverride({
        minScore: editCommon.minScore,
        llmModel: editCommon.llmModel,
        searches: editTargets,
        isEnabled,
      });
      setIsEditing(false);
      toast.success("LinkedIn rules saved");
    } catch (error: unknown) {
      toast.error(getApiErrorMessage(error, "Failed to save configuration"));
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

  const updateTargetField = <K extends keyof LinkedInSearchTarget>(
    index: number,
    field: K,
    value: LinkedInSearchTarget[K]
  ) => {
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
      <div className="p-6 bg-[#121622] rounded-2xl border border-white/[0.08] text-[#7a8296] text-xs font-mono flex items-center gap-2">
        <Loader2 className="w-4 h-4 animate-spin text-blue-400" />
        <span>Loading LinkedIn multi-location config</span>
      </div>
    );
  }

  return (
    <div className="bg-[#121622] border border-white/[0.08] rounded-2xl p-5 sm:p-6 space-y-5">
      {/* Top Header */}
      <ConfigCardHeader
        icon={<Settings2 size={18} strokeWidth={1.5} />}
        iconClassName="bg-[#1a1f2e] border-white/[0.08] text-blue-400"
        title="LinkedIn multi-search & AI rules"
        badge={<span className="px-2 py-0.5 rounded-md bg-[#0d1018] border border-white/[0.08] text-[#a3a9b8] text-[11px] font-mono tabular-nums whitespace-nowrap">
            {targets.length} {targets.length === 1 ? "location" : "locations"}
          </span>}
        description="Search targets across multiple locations; pages exhaust per location before advancing."
      >
          {/* Enabled Switch */}
          <div className="flex items-center gap-2 bg-[#0d1018] px-3 py-1.5 rounded-lg border border-white/[0.08]" title="Enable or disable LinkedIn scraper in source selection">
            <span className="text-xs font-medium text-[#a3a9b8]">
              {isEnabled !== false ? "Enabled" : "Disabled"}
            </span>
            <button
              onClick={async () => {
                const nextVal = isEnabled === false ? true : false;
                try {
                  await updateLinkedinConfig({
                    ...(fetchedConfig || {}),
                    minScore: commonConfig.minScore,
                    llmModel: commonConfig.llmModel,
                    searches: targets,
                    isEnabled: nextVal,
                  } as LinkedinConfigData).unwrap();
                  setSavedOverride({
                    minScore: commonConfig.minScore,
                    llmModel: commonConfig.llmModel,
                    searches: targets,
                    isEnabled: nextVal,
                  });
                  toast.success(`LinkedIn scraper ${nextVal ? "enabled" : "disabled"}`);
                } catch {
                  toast.error("Failed to update LinkedIn status");
                }
              }}
              className={`w-9 h-5 rounded-full transition-colors relative flex items-center cursor-pointer ${isEnabled !== false ? 'bg-blue-600' : 'bg-slate-700'}`}
            >
              <div className={`w-3.5 h-3.5 bg-white rounded-full shadow-sm absolute transition-transform ${isEnabled !== false ? 'translate-x-4' : 'translate-x-0.5'}`} />
            </button>
          </div>

          {!isEditing ? (
            <button
              onClick={startEditing}
              title="Edit rules and locations"
              aria-label="Edit rules and locations"
              className="px-3.5 py-1.5 min-h-9 sm:min-h-0 bg-[#1a1f2e] hover:bg-white/[0.08] text-[#eef0f5] border border-white/[0.08] rounded-lg font-medium text-xs transition-colors cursor-pointer"
            >
              Edit rules
            </button>
          ) : (
            <div className="flex items-center gap-2">
              <button
                onClick={handleCancel}
                disabled={isSaving}
                className="px-3.5 py-1.5 border border-white/[0.08] bg-[#1a1f2e] hover:bg-white/[0.08] text-[#a3a9b8] hover:text-[#eef0f5] rounded-lg font-medium text-xs flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <X size={13} strokeWidth={1.5} /> Cancel
              </button>
              <button
                onClick={handleSave}
                disabled={isSaving}
                className="px-4 py-1.5 bg-blue-600 hover:bg-blue-500 text-white rounded-lg font-medium text-xs flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <Save size={13} strokeWidth={1.5} /> {isSaving ? "Saving" : "Save rules"}
              </button>
            </div>
          )}
      </ConfigCardHeader>

      {/* Common AI Evaluation Settings */}
      <div className="bg-[#0d1018] border border-white/[0.07] rounded-xl p-4">
        <div className="flex items-center gap-2 mb-3">
          <Sliders size={15} strokeWidth={1.5} className="text-blue-400" />
          <h3 className="text-xs font-medium text-[#eef0f5]">Common AI evaluation settings</h3>
        </div>

        {!isEditing ? (
          <div className="flex flex-wrap gap-2.5">
            <div className="flex-1 min-w-[9rem] border border-white/[0.06] px-3 py-2 rounded-lg bg-[#121622]">
              <p className="text-[11px] text-[#7a8296]">Min score</p>
              <p className="font-semibold text-emerald-400 text-sm font-mono tabular-nums">{commonConfig.minScore} / 100</p>
            </div>
            <div className="flex-1 min-w-[9rem] border border-white/[0.06] px-3 py-2 rounded-lg bg-[#121622] flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[11px] text-[#7a8296]">Common AI model</p>
                <p className="font-medium text-[#eef0f5] font-mono text-xs truncate mt-0.5" title={commonConfig.llmModel}>{commonConfig.llmModel}</p>
              </div>
              <Bot size={15} strokeWidth={1.5} className="text-[#7a8296] shrink-0" />
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-[repeat(auto-fit,minmax(11rem,1fr))] gap-4">
            <div>
              <label className="block text-xs font-medium text-[#a3a9b8] mb-1.5">
                Min score threshold (0–100)
              </label>
              <input
                type="number"
                min="0"
                max="100"
                value={editCommon.minScore}
                onChange={(e) => setEditCommon((prev) => ({ ...prev, minScore: parseInt(e.target.value) || 0 }))}
                className="w-full px-3.5 py-2 bg-[#121622] border border-white/[0.08] rounded-lg text-[#eef0f5] text-xs focus:border-blue-500/60 focus:outline-none tabular-nums"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#a3a9b8] mb-1.5">
                Common AI model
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
      <div className="space-y-3">
        <div className="flex flex-wrap gap-2 justify-between items-center">
          <div className="flex items-center gap-2">
            <Layers size={15} strokeWidth={1.5} className="text-blue-400" />
            <h3 className="text-xs font-medium text-[#eef0f5] tabular-nums">
              Search targets ({isEditing ? editTargets.length : targets.length})
            </h3>
          </div>

          {isEditing && (
            <button
              type="button"
              onClick={addTarget}
              className="px-3 py-1.5 bg-[#1a1f2e] hover:bg-white/[0.08] text-[#eef0f5] border border-white/[0.08] rounded-lg font-medium text-xs flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <Plus size={13} strokeWidth={1.5} /> Add location target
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
                  className="border border-white/[0.07] rounded-xl bg-[#0d1018] px-3.5 py-3 space-y-2 hover:border-white/[0.12] transition-colors min-w-0"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="w-6 h-6 shrink-0 rounded-md bg-[#1a1f2e] text-[#a3a9b8] border border-white/[0.08] text-xs font-mono tabular-nums flex items-center justify-center">
                      {idx + 1}
                    </span>
                    <h4 className="font-medium text-[#eef0f5] text-sm truncate min-w-0 flex-1" title={target.role}>
                      {target.role || <span className="text-[#7a8296] font-normal">Role not set</span>}
                    </h4>
                    <span className="flex items-center gap-1 text-xs font-medium text-[#a3a9b8] min-w-0 max-w-[45%]" title={target.location}>
                      <MapPin size={13} strokeWidth={1.5} className="text-[#7a8296] shrink-0" />
                      <span className="truncate">{target.location || <span className="text-[#7a8296] font-normal">Not set</span>}</span>
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                    {badges.map((b, bi) => (
                      <span key={bi} className={`px-2 py-0.5 rounded-md text-[11px] font-medium border ${b.badgeColor}`}>
                        {b.label}
                      </span>
                    ))}
                    {salary && (
                      <span className="px-2 py-0.5 rounded-md text-[11px] font-mono tabular-nums border bg-emerald-500/10 text-emerald-400 border-emerald-500/20 max-w-full truncate" title={`Min salary ${salary}`}>
                        {salary}
                      </span>
                    )}
                    {modelDiffers && (
                      <span className="px-2 py-0.5 rounded-md text-[11px] font-mono border bg-[#1a1f2e] text-[#a3a9b8] border-white/[0.08] max-w-full truncate" title={`AI model ${target.llmModel}`}>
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
                  className="border border-white/[0.08] rounded-xl bg-[#0d1018] p-5 space-y-4 relative"
                >
                  <div className="flex flex-wrap gap-2 items-center justify-between border-b border-white/[0.06] pb-3">
                    <div className="flex items-center gap-2">
                      <span className="w-6 h-6 rounded-md bg-[#1a1f2e] text-[#a3a9b8] border border-white/[0.08] text-xs font-mono tabular-nums flex items-center justify-center">
                        {idx + 1}
                      </span>
                      <h4 className="font-medium text-[#eef0f5] text-sm">
                        Search target {idx + 1} {target.location ? `(${target.location})` : ""}
                      </h4>
                    </div>

                    {editTargets.length > 1 && (
                      <button
                        type="button"
                        onClick={() => removeTarget(idx)}
                        className="px-2.5 py-1 text-rose-400 hover:text-rose-300 hover:bg-rose-500/10 rounded-lg text-xs font-medium flex items-center gap-1 transition-colors cursor-pointer"
                      >
                        <Trash2 size={13} strokeWidth={1.5} /> Remove
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-[repeat(auto-fit,minmax(11rem,1fr))] gap-4">
                    {/* Target Role */}
                    <div>
                      <label className="block text-xs font-medium text-[#a3a9b8] mb-1.5">
                        Target role
                      </label>
                      <input
                        type="text"
                        value={target.role}
                        onChange={(e) => updateTargetField(idx, "role", e.target.value)}
                        placeholder="e.g. Full Stack Developer"
                        className="w-full px-3.5 py-2 bg-[#121622] border border-white/[0.08] rounded-lg text-[#eef0f5] text-xs focus:border-blue-500/60 focus:outline-none"
                      />
                    </div>

                    {/* Location */}
                    <div>
                      <label className="block text-xs font-medium text-[#a3a9b8] mb-1.5">
                        Location
                      </label>
                      <input
                        type="text"
                        value={target.location}
                        onChange={(e) => updateTargetField(idx, "location", e.target.value)}
                        placeholder="e.g. Gurugram, Bengaluru, or Remote"
                        className="w-full px-3.5 py-2 bg-[#121622] border border-white/[0.08] rounded-lg text-[#eef0f5] text-xs focus:border-blue-500/60 focus:outline-none"
                      />
                    </div>

                    {/* Work Mode Multi-Select via React-Select */}
                    <div className="col-span-1 md:col-span-2">
                      <label className="block text-xs font-medium text-[#a3a9b8] mb-1.5">
                        Work mode (LinkedIn f_WT filter)
                      </label>
                      <DarkSelect
                        isMulti
                        instanceId={`work-mode-select-${idx}`}
                        options={WORK_MODE_OPTIONS}
                        value={selectValue}
                        onChange={(selectedValues: string[]) => updateTargetField(idx, "workMode", selectedValues)}
                        placeholder="Select work modes (On-site, Remote, Hybrid)"
                        closeMenuOnSelect={false}
                      />
                      <p className="text-[11px] text-[#7a8296] mt-1">
                        Multi-select sets LinkedIn filter: 1 = On-site, 2 = Remote, 3 = Hybrid (encoded as %2C).
                      </p>
                    </div>

                    {/* Minimum Salary */}
                    <div>
                      <label className="block text-xs font-medium text-[#a3a9b8] mb-1.5">
                        Minimum salary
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
                          className="w-2/3 px-3.5 py-2 bg-[#121622] border border-white/[0.08] rounded-lg text-[#eef0f5] text-xs focus:border-blue-500/60 focus:outline-none tabular-nums"
                        />
                      </div>
                    </div>

                    {/* Salary Period & Model */}
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-xs font-medium text-[#a3a9b8] mb-1.5">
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
                        <label className="block text-xs font-medium text-[#a3a9b8] mb-1.5">
                          AI LLM model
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
                      <label className="block text-xs font-medium text-[#a3a9b8] mb-1.5">
                        Custom evaluation instructions
                      </label>
                      <textarea
                        value={target.customInstructions || ""}
                        onChange={(e) => updateTargetField(idx, "customInstructions", e.target.value)}
                        className="w-full px-3.5 py-2 bg-[#121622] border border-white/[0.08] rounded-lg text-[#eef0f5] text-xs focus:border-blue-500/60 focus:outline-none min-h-[85px]"
                        placeholder="e.g. Ignore 4+ years required experience, focus on Next.js, React, Node.js"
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
                className="w-full py-2.5 border border-dashed border-white/[0.12] hover:border-blue-500/50 hover:bg-blue-500/5 text-[#a3a9b8] hover:text-[#eef0f5] rounded-xl text-xs font-medium flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <Plus size={15} strokeWidth={1.5} /> Add another location target
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}


