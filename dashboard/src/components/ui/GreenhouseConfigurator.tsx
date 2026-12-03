"use client";

import ConfigCardHeader from "./ConfigCardHeader";
import { useMemo, useState } from "react";
import {
  Settings2,
  Save,
  X,
  Leaf,
  Sparkles,
  Link2,
  Wand2,
  Loader2,
} from "lucide-react";
import toast from "react-hot-toast";
import {
  useGetGreenhouseConfigQuery,
  useUpdateGreenhouseConfigMutation,
  GreenhouseConfigData,
} from "@/lib/store/api/configsApi";
import DarkSelect, { LLM_MODEL_OPTIONS } from "./DarkSelect";

const DATE_POSTED_OPTIONS = [
  { value: "", label: "Any Time" },
  { value: "past_day", label: "Past 24 Hours" },
  { value: "past_five_days", label: "Past 5 Days" },
  { value: "past_ten_days", label: "Past 10 Days" },
  { value: "past_thirty_days", label: "Past 30 Days" },
];

const SALARY_BUCKET_OPTIONS = [
  { value: "", label: "Any Salary" },
  { value: "less_than_40k", label: "Less than $40k" },
  { value: "more_than_40k", label: "$40k+" },
  { value: "more_than_60k", label: "$60k+" },
  { value: "more_than_80k", label: "$80k+" },
  { value: "more_than_100k", label: "$100k+" },
  { value: "more_than_120k", label: "$120k+" },
  { value: "more_than_140k", label: "$140k+" },
  { value: "more_than_160k", label: "$160k+" },
  { value: "more_than_180k", label: "$180k+" },
  { value: "more_than_200k", label: "$200k+" },
];

const WORK_TYPE_CHOICES = [
  { value: "remote", label: "Remote" },
  { value: "hybrid", label: "Hybrid" },
  { value: "in_person", label: "In-Person" },
];

const EMPLOYMENT_TYPE_CHOICES = [
  { value: "full_time", label: "Full-time" },
  { value: "part_time", label: "Part-time" },
  { value: "contract", label: "Contract" },
  { value: "temporary", label: "Temporary" },
  { value: "internship", label: "Internship" },
];

const DEFAULT_CONFIG: GreenhouseConfigData = {
  isEnabled: false,
  role: "",
  location: "",
  datePosted: "past_ten_days",
  salaryBucket: "",
  workTypes: ["remote", "hybrid"],
  employmentTypes: ["full_time"],
  customUrl: "",
  maxJobs: 30,
  salaryMin: "",
  salaryCurrency: "USD",
  salaryPeriod: "Yearly",
  customInstructions: "",
  minScore: 75,
  llmModel: "openai/gpt-oss-120b",
};

function parseMyGreenhouseUrl(rawUrl: string): Partial<GreenhouseConfigData> | null {
  try {
    const u = new URL(rawUrl.trim());
    if (!u.hostname.includes("greenhouse.io")) return null;
    const sp = u.searchParams;
    const workTypes = [
      ...sp.getAll("work_type[]"),
      ...sp.getAll("work_type"),
    ].filter(Boolean);
    const employmentTypes = [
      ...sp.getAll("employment_type[]"),
      ...sp.getAll("employment_type"),
    ].filter(Boolean);

    return {
      role: sp.get("query") || "",
      location: sp.get("location") || "",
      datePosted: sp.get("date_posted") || "",
      salaryBucket: sp.get("salary") || "",
      workTypes: workTypes.length > 0 ? Array.from(new Set(workTypes)) : [],
      employmentTypes:
        employmentTypes.length > 0 ? Array.from(new Set(employmentTypes)) : [],
    };
  } catch {
    return null;
  }
}

export default function GreenhouseConfigurator() {
  const { data: fetchedConfig, isLoading } = useGetGreenhouseConfigQuery();
  const [updateGreenhouseConfig, { isLoading: isSaving }] =
    useUpdateGreenhouseConfigMutation();

  const [savedOverride, setSavedOverride] =
    useState<GreenhouseConfigData | null>(null);
  const config = useMemo<GreenhouseConfigData>(
    () => ({ ...DEFAULT_CONFIG, ...(fetchedConfig || {}), ...(savedOverride || {}) }),
    [fetchedConfig, savedOverride]
  );

  const [isEditing, setIsEditing] = useState(false);
  const [editConfig, setEditConfig] =
    useState<GreenhouseConfigData>(DEFAULT_CONFIG);

  const startEditing = () => {
    setEditConfig({ ...config });
    setIsEditing(true);
  };

  const handleSave = async () => {
    try {
      await updateGreenhouseConfig(editConfig).unwrap();
      setSavedOverride(editConfig);
      setIsEditing(false);
      toast.success("MyGreenhouse configuration saved!");
    } catch (error: unknown) {
      const msg =
        error && typeof error === "object" && "data" in error
          ? (error as { data?: { error?: string } }).data?.error
          : undefined;
      toast.error(msg || "Failed to save configuration.");
    }
  };

  const handleCancel = () => {
    setEditConfig({ ...config });
    setIsEditing(false);
  };

  const updateConfig = <K extends keyof GreenhouseConfigData>(
    field: K,
    value: GreenhouseConfigData[K]
  ) => {
    setEditConfig((prev) => ({ ...prev, [field]: value }));
  };

  const toggleArrayValue = (
    field: "workTypes" | "employmentTypes",
    val: string
  ) => {
    setEditConfig((prev) => {
      const current = Array.isArray(prev[field]) ? prev[field]! : [];
      const next = current.includes(val)
        ? current.filter((item) => item !== val)
        : [...current, val];
      return { ...prev, [field]: next };
    });
  };

  const handleParseCustomUrl = () => {
    const parsed = parseMyGreenhouseUrl(editConfig.customUrl || "");
    if (!parsed) {
      toast.error("Enter a valid my.greenhouse.io/jobs/search?... URL first.");
      return;
    }
    setEditConfig((prev) => ({ ...prev, ...parsed }));
    toast.success("Extracted query & filters from the MyGreenhouse URL.");
  };

  if (isLoading) {
    return (
      <div className="p-6 bg-[#121622] rounded-2xl border border-white/[0.08] text-[#7a8296] text-xs font-mono flex items-center gap-2">
        <Loader2 className="w-4 h-4 animate-spin text-blue-400" />
        <span>Loading MyGreenhouse configuration</span>
      </div>
    );
  }

  const activeWorkTypes = Array.isArray(
    isEditing ? editConfig.workTypes : config.workTypes
  )
    ? (isEditing ? editConfig.workTypes : config.workTypes)!
    : [];
  const activeEmploymentTypes = Array.isArray(
    isEditing ? editConfig.employmentTypes : config.employmentTypes
  )
    ? (isEditing ? editConfig.employmentTypes : config.employmentTypes)!
    : [];

  return (
    <div className="bg-[#121622] border border-white/[0.08] rounded-2xl p-5 sm:p-6 space-y-5">
      <ConfigCardHeader
        icon={<Leaf size={18} strokeWidth={1.5} />}
        iconClassName="bg-[#1a1f2e] border-white/[0.08] text-emerald-400"
        title="MyGreenhouse search config"
        badge={
          <span className="px-2 py-0.5 rounded-md text-[11px] font-mono bg-[#0d1018] text-[#a3a9b8] border border-white/[0.08] whitespace-nowrap">
            ATS aggregator · Auth browser
          </span>
        }
        description="Search jobs across Greenhouse boards via my.greenhouse.io using a search URL or filter controls."
      >
        <div
          className="flex items-center gap-2 bg-[#0d1018] px-3 py-1.5 rounded-lg border border-white/[0.08]"
          title="Enable or disable MyGreenhouse scraper across the application"
        >
          <span className="text-xs font-medium text-[#a3a9b8]">
            {config.isEnabled !== false ? "Enabled" : "Disabled"}
          </span>
          <button
            type="button"
            onClick={async () => {
              const nextVal = config.isEnabled === false;
              const updated = { ...config, isEnabled: nextVal };
              setSavedOverride(updated);
              setEditConfig((prev) => ({ ...prev, isEnabled: nextVal }));
              try {
                await updateGreenhouseConfig(updated).unwrap();
                toast.success(
                  `MyGreenhouse scraper ${nextVal ? "enabled" : "disabled"}`
                );
              } catch {
                toast.error("Failed to update status");
              }
            }}
            className={`w-9 h-5 rounded-full transition-colors relative flex items-center cursor-pointer ${
              config.isEnabled !== false ? "bg-blue-600" : "bg-slate-700"
            }`}
          >
            <div
              className={`w-3.5 h-3.5 bg-white rounded-full shadow-sm absolute transition-transform ${
                config.isEnabled !== false ? "translate-x-4" : "translate-x-0.5"
              }`}
            />
          </button>
        </div>

        {isEditing ? (
          <div className="flex gap-2">
            <button
              type="button"
              onClick={handleCancel}
              disabled={isSaving}
              className="px-3 py-1.5 rounded-lg border border-white/[0.08] bg-[#1a1f2e] hover:bg-white/[0.08] text-[#a3a9b8] hover:text-[#eef0f5] text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <X size={13} strokeWidth={1.5} />
              Cancel
            </button>
            <button
              type="button"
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
            type="button"
            onClick={startEditing}
            className="px-3 py-1.5 min-h-9 sm:min-h-0 rounded-lg border border-white/[0.08] bg-[#1a1f2e] hover:bg-white/[0.08] text-[#eef0f5] text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <Settings2 size={13} strokeWidth={1.5} />
            Edit config
          </button>
        )}
      </ConfigCardHeader>

      <div className="space-y-4">
        {/* Custom Search URL Override */}
        <div className="space-y-1.5 bg-[#0d1018] p-4 rounded-xl border border-white/[0.07]">
          <div className="flex flex-wrap gap-2 items-center justify-between">
            <label className="text-xs font-medium text-[#eef0f5] flex items-center gap-1.5">
              <Link2 size={13} strokeWidth={1.5} className="text-blue-400" />
              MyGreenhouse search URL (optional override)
            </label>
            {isEditing ? (
              <button
                type="button"
                onClick={handleParseCustomUrl}
                className="text-[11px] font-mono text-blue-400 hover:text-blue-300 flex items-center gap-1 bg-blue-500/10 px-2 py-0.5 rounded-md border border-blue-500/20 cursor-pointer"
              >
                <Wand2 size={11} strokeWidth={1.5} />
                Parse URL into filters
              </button>
            ) : (
              <span className="text-[11px] text-[#7a8296] font-mono">
                Requires Chrome login to my.greenhouse.io
              </span>
            )}
          </div>
          {isEditing ? (
            <input
              type="text"
              value={editConfig.customUrl || ""}
              onChange={(e) => updateConfig("customUrl", e.target.value)}
              placeholder="https://my.greenhouse.io/jobs/search?query=frontend&date_posted=past_ten_days"
              className="w-full bg-[#121622] border border-white/[0.08] rounded-lg px-3 py-2 text-xs text-[#eef0f5] placeholder-[#7a8296] focus:outline-none focus:border-blue-500/60 font-mono"
            />
          ) : (
            <div className="text-xs font-mono text-[#a3a9b8] truncate bg-[#121622] px-3 py-2 rounded-lg border border-white/[0.06]">
              {config.customUrl || (
                <span className="text-[#7a8296] font-sans">
                  None specified (building search URL from filters below)
                </span>
              )}
            </div>
          )}
        </div>

        {/* Row 1: Role, Location, Date Posted, Salary */}
        <div className="grid grid-cols-[repeat(auto-fit,minmax(11rem,1fr))] gap-4">
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-[#a3a9b8] block">
              Search query (role)
            </label>
            {isEditing ? (
              <input
                type="text"
                value={editConfig.role || ""}
                onChange={(e) => updateConfig("role", e.target.value)}
                placeholder="frontend, react, full stack"
                className="w-full bg-[#0d1018] border border-white/[0.08] rounded-lg px-3 py-2 text-xs text-[#eef0f5] placeholder-[#7a8296] focus:outline-none focus:border-blue-500/60"
              />
            ) : (
              <div className="text-xs font-medium text-[#eef0f5] bg-[#0d1018] px-3 py-2 rounded-lg border border-white/[0.07]">
                {config.role || (
                  <span className="text-[#7a8296] font-normal">
                    Not set
                  </span>
                )}
              </div>
            )}
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-[#a3a9b8] block">
              Location (optional)
            </label>
            {isEditing ? (
              <input
                type="text"
                value={editConfig.location || ""}
                onChange={(e) => updateConfig("location", e.target.value)}
                placeholder="United States, India, Remote"
                className="w-full bg-[#0d1018] border border-white/[0.08] rounded-lg px-3 py-2 text-xs text-[#eef0f5] placeholder-[#7a8296] focus:outline-none focus:border-blue-500/60"
              />
            ) : (
              <div className="text-xs font-medium text-[#eef0f5] bg-[#0d1018] px-3 py-2 rounded-lg border border-white/[0.07]">
                {config.location || (
                  <span className="text-[#7a8296] font-normal">Any</span>
                )}
              </div>
            )}
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-[#a3a9b8] block">
              Date posted
            </label>
            {isEditing ? (
              <DarkSelect
                options={DATE_POSTED_OPTIONS}
                value={editConfig.datePosted || ""}
                onChange={(val) => updateConfig("datePosted", val)}
                accentColor="cyan"
              />
            ) : (
              <div className="text-xs font-medium text-[#eef0f5] bg-[#0d1018] px-3 py-2 rounded-lg border border-white/[0.07]">
                {DATE_POSTED_OPTIONS.find(
                  (o) => o.value === (config.datePosted || "")
                )?.label ||
                  config.datePosted ||
                  "Any Time"}
              </div>
            )}
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-[#a3a9b8] block">
              Salary filter
            </label>
            {isEditing ? (
              <DarkSelect
                options={SALARY_BUCKET_OPTIONS}
                value={editConfig.salaryBucket || ""}
                onChange={(val) => updateConfig("salaryBucket", val)}
                accentColor="cyan"
              />
            ) : (
              <div className="text-xs font-medium text-[#eef0f5] bg-[#0d1018] px-3 py-2 rounded-lg border border-white/[0.07]">
                {SALARY_BUCKET_OPTIONS.find(
                  (o) => o.value === (config.salaryBucket || "")
                )?.label ||
                  config.salaryBucket ||
                  "Any Salary"}
              </div>
            )}
          </div>
        </div>

        {/* Multi-select chips: Work Type & Employment Type */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-[#a3a9b8] block">
              Work type (<code className="font-mono text-[11px]">work_type[]</code>)
            </label>
            <div className="flex flex-wrap gap-1.5">
              {WORK_TYPE_CHOICES.map((choice) => {
                const selected = activeWorkTypes.includes(choice.value);
                return (
                  <button
                    key={choice.value}
                    type="button"
                    disabled={!isEditing}
                    onClick={() =>
                      isEditing && toggleArrayValue("workTypes", choice.value)
                    }
                    className={`px-2.5 py-1 rounded-lg text-xs font-medium border transition-colors ${
                      selected
                        ? "bg-blue-500/15 text-blue-300 border-blue-500/40"
                        : "bg-[#0d1018] text-[#a3a9b8] border-white/[0.08]"
                    } ${isEditing ? "cursor-pointer hover:border-white/[0.16]" : "opacity-90"}`}
                  >
                    {choice.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-[#a3a9b8] block">
              Employment type (<code className="font-mono text-[11px]">employment_type[]</code>)
            </label>
            <div className="flex flex-wrap gap-1.5">
              {EMPLOYMENT_TYPE_CHOICES.map((choice) => {
                const selected = activeEmploymentTypes.includes(choice.value);
                return (
                  <button
                    key={choice.value}
                    type="button"
                    disabled={!isEditing}
                    onClick={() =>
                      isEditing &&
                      toggleArrayValue("employmentTypes", choice.value)
                    }
                    className={`px-2.5 py-1 rounded-lg text-xs font-medium border transition-colors ${
                      selected
                        ? "bg-blue-500/15 text-blue-300 border-blue-500/40"
                        : "bg-[#0d1018] text-[#a3a9b8] border-white/[0.08]"
                    } ${isEditing ? "cursor-pointer hover:border-white/[0.16]" : "opacity-90"}`}
                  >
                    {choice.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Row 2: Max Jobs, Min Score, LLM Model */}
        <div className="grid grid-cols-[repeat(auto-fit,minmax(11rem,1fr))] gap-4">
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-[#a3a9b8] block">
              Max jobs per run
            </label>
            {isEditing ? (
              <input
                type="number"
                min={1}
                max={200}
                value={editConfig.maxJobs ?? 30}
                onChange={(e) =>
                  updateConfig("maxJobs", Number(e.target.value))
                }
                className="w-full bg-[#0d1018] border border-white/[0.08] rounded-lg px-3 py-2 text-xs text-[#eef0f5] focus:outline-none focus:border-blue-500/60 tabular-nums"
              />
            ) : (
              <div className="text-xs font-medium text-[#eef0f5] bg-[#0d1018] px-3 py-2 rounded-lg border border-white/[0.07] font-mono tabular-nums">
                {config.maxJobs ?? 30} jobs
              </div>
            )}
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-[#a3a9b8] block">
              Min match score
            </label>
            {isEditing ? (
              <input
                type="number"
                min={50}
                max={100}
                value={editConfig.minScore ?? 75}
                onChange={(e) =>
                  updateConfig("minScore", Number(e.target.value))
                }
                className="w-full bg-[#0d1018] border border-white/[0.08] rounded-lg px-3 py-2 text-xs text-[#eef0f5] focus:outline-none focus:border-blue-500/60 tabular-nums"
              />
            ) : (
              <div className="text-xs font-semibold text-emerald-400 font-mono tabular-nums bg-[#0d1018] px-3 py-2 rounded-lg border border-white/[0.07]">
                {config.minScore ?? 75}% threshold
              </div>
            )}
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-[#a3a9b8] block">
              LLM evaluation model
            </label>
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
              onChange={(e) =>
                updateConfig("customInstructions", e.target.value)
              }
              placeholder="e.g. Prioritize React, TypeScript, Next.js product engineering roles"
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
