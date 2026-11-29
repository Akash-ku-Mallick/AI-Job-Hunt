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
      <div className="p-6 bg-slate-900/80 rounded-3xl border border-slate-800 text-slate-400 text-xs font-mono animate-pulse">
        Loading MyGreenhouse Configuration...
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
    <div className="bg-slate-900/80 border border-slate-800/80 rounded-3xl p-6 shadow-xl space-y-6">
      <ConfigCardHeader
        icon={<Leaf size={20} />}
        iconClassName="bg-emerald-500/10 border-emerald-500/20 text-emerald-400"
        title="MyGreenhouse Search Config"
        badge={
          <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-emerald-500/10 text-emerald-300 border border-emerald-500/20 whitespace-nowrap">
            ATS AGGREGATOR &middot; AUTH BROWSER
          </span>
        }
        description="Search jobs across Greenhouse customer boards via my.greenhouse.io using a custom search URL or filter controls."
      >
        <div
          className="flex items-center gap-2 bg-slate-950 px-3 py-1.5 rounded-full border border-slate-800"
          title="Enable or disable MyGreenhouse scraper across the application"
        >
          <span className="text-xs font-semibold text-slate-300">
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
            className={`w-9 h-5 rounded-full transition-colors relative flex items-center ${
              config.isEnabled !== false ? "bg-emerald-600" : "bg-slate-700"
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
              className="px-3 py-1.5 rounded-xl border border-slate-700 hover:bg-slate-800 text-slate-300 text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer"
            >
              <X size={14} />
              Cancel
            </button>
            <button
              type="button"
              onClick={handleSave}
              disabled={isSaving}
              className="px-4 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold flex items-center gap-1.5 shadow-lg shadow-emerald-600/20 transition-all cursor-pointer"
            >
              <Save size={14} />
              {isSaving ? "Saving..." : "Save Config"}
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={startEditing}
            className="px-3 py-1.5 min-h-9 sm:min-h-0 rounded-xl border border-slate-700 hover:bg-slate-800 text-slate-300 text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer"
          >
            <Settings2 size={14} />
            Edit Config
          </button>
        )}
      </ConfigCardHeader>

      <div className="space-y-4">
        {/* Custom Search URL Override */}
        <div className="space-y-1.5 bg-slate-950/60 p-4 rounded-2xl border border-slate-800/80">
          <div className="flex flex-wrap gap-2 items-center justify-between">
            <label className="text-xs font-bold text-emerald-300 flex items-center gap-1.5">
              <Link2 size={13} />
              MyGreenhouse Search URL (Optional Exact Override)
            </label>
            {isEditing ? (
              <button
                type="button"
                onClick={handleParseCustomUrl}
                className="text-[11px] font-mono text-emerald-300 hover:text-emerald-200 flex items-center gap-1 bg-emerald-500/10 px-2 py-0.5 rounded-md border border-emerald-500/20 cursor-pointer"
              >
                <Wand2 size={11} />
                Parse URL into Filters
              </button>
            ) : (
              <span className="text-[10px] text-slate-500 font-mono">
                Requires Chrome login to my.greenhouse.io
              </span>
            )}
          </div>
          {isEditing ? (
            <input
              type="text"
              value={editConfig.customUrl || ""}
              onChange={(e) => updateConfig("customUrl", e.target.value)}
              placeholder="https://my.greenhouse.io/jobs/search?query=frontend&date_posted=past_ten_days&salary=more_than_80k&work_type[]=remote&work_type[]=hybrid&employment_type[]=full_time"
              className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:ring-1 focus:ring-emerald-500 font-mono"
            />
          ) : (
            <div className="text-xs font-mono text-slate-300 truncate bg-slate-900/80 px-3 py-2 rounded-xl border border-slate-800">
              {config.customUrl || (
                <span className="text-slate-500 italic">
                  None specified (building search URL from filters below)
                </span>
              )}
            </div>
          )}
        </div>

        {/* Row 1: Role, Location, Date Posted, Salary */}
        <div className="grid grid-cols-[repeat(auto-fit,minmax(11rem,1fr))] gap-4">
          <div className="space-y-1">
            <label className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
              Search Query (Role)
            </label>
            {isEditing ? (
              <input
                type="text"
                value={editConfig.role || ""}
                onChange={(e) => updateConfig("role", e.target.value)}
                placeholder="frontend, react, full stack"
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:ring-1 focus:ring-emerald-500"
              />
            ) : (
              <div className="text-xs font-semibold text-white bg-slate-950 px-3 py-2 rounded-xl border border-slate-800/80">
                {config.role || (
                  <span className="text-slate-500 italic font-normal">
                    Not set
                  </span>
                )}
              </div>
            )}
          </div>

          <div className="space-y-1">
            <label className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
              Location (Optional)
            </label>
            {isEditing ? (
              <input
                type="text"
                value={editConfig.location || ""}
                onChange={(e) => updateConfig("location", e.target.value)}
                placeholder="United States, India, Remote"
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:ring-1 focus:ring-emerald-500"
              />
            ) : (
              <div className="text-xs font-semibold text-white bg-slate-950 px-3 py-2 rounded-xl border border-slate-800/80">
                {config.location || (
                  <span className="text-slate-500 italic font-normal">Any</span>
                )}
              </div>
            )}
          </div>

          <div className="space-y-1">
            <label className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
              Date Posted
            </label>
            {isEditing ? (
              <DarkSelect
                options={DATE_POSTED_OPTIONS}
                value={editConfig.datePosted || ""}
                onChange={(val) => updateConfig("datePosted", val)}
                accentColor="cyan"
              />
            ) : (
              <div className="text-xs font-semibold text-white bg-slate-950 px-3 py-2 rounded-xl border border-slate-800/80">
                {DATE_POSTED_OPTIONS.find(
                  (o) => o.value === (config.datePosted || "")
                )?.label ||
                  config.datePosted ||
                  "Any Time"}
              </div>
            )}
          </div>

          <div className="space-y-1">
            <label className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
              Salary Filter
            </label>
            {isEditing ? (
              <DarkSelect
                options={SALARY_BUCKET_OPTIONS}
                value={editConfig.salaryBucket || ""}
                onChange={(val) => updateConfig("salaryBucket", val)}
                accentColor="cyan"
              />
            ) : (
              <div className="text-xs font-semibold text-white bg-slate-950 px-3 py-2 rounded-xl border border-slate-800/80">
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
            <label className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
              Work Type (`work_type[]`)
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
                        ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/40"
                        : "bg-slate-950 text-slate-400 border-slate-800"
                    } ${isEditing ? "cursor-pointer hover:border-slate-600" : "opacity-90"}`}
                  >
                    {choice.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
              Employment Type (`employment_type[]`)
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
                        ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/40"
                        : "bg-slate-950 text-slate-400 border-slate-800"
                    } ${isEditing ? "cursor-pointer hover:border-slate-600" : "opacity-90"}`}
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
          <div className="space-y-1">
            <label className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
              Max Jobs per Run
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
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:ring-1 focus:ring-emerald-500"
              />
            ) : (
              <div className="text-xs font-semibold text-white bg-slate-950 px-3 py-2 rounded-xl border border-slate-800/80 font-mono">
                {config.maxJobs ?? 30} jobs
              </div>
            )}
          </div>

          <div className="space-y-1">
            <label className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
              Min Match Score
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
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:ring-1 focus:ring-emerald-500"
              />
            ) : (
              <div className="text-xs font-semibold text-emerald-400 font-mono bg-slate-950 px-3 py-2 rounded-xl border border-slate-800/80">
                {config.minScore ?? 75}% Threshold
              </div>
            )}
          </div>

          <div className="space-y-1">
            <label className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
              LLM Evaluation Model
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
              <div className="text-xs font-semibold text-indigo-400 font-mono bg-slate-950 px-3 py-2 rounded-xl border border-slate-800/80">
                {config.llmModel || "openai/gpt-oss-120b"}
              </div>
            )}
          </div>
        </div>

        {/* Custom AI Filtering Instructions */}
        <div className="space-y-1">
          <label className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider flex items-center gap-1.5">
            <Sparkles size={13} className="text-amber-400" />
            AI Fit & Screening Instructions
          </label>
          {isEditing ? (
            <textarea
              rows={3}
              value={editConfig.customInstructions || ""}
              onChange={(e) =>
                updateConfig("customInstructions", e.target.value)
              }
              placeholder="e.g. Prioritize React, TypeScript, Next.js product engineering roles. Skip US clearance roles."
              className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:ring-1 focus:ring-emerald-500"
            />
          ) : (
            <div className="text-xs text-slate-300 bg-slate-950 px-3 py-2 rounded-xl border border-slate-800/80 whitespace-pre-wrap">
              {config.customInstructions || "No custom instructions defined."}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
