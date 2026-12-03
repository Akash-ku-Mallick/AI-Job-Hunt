"use client";

import ConfigCardHeader from "./ConfigCardHeader";
import { useMemo, useState } from "react";
import { Settings2, Save, X, Plus, Trash2, MapPin, DollarSign, Layers, Globe, Loader2 } from "lucide-react";
import toast from "react-hot-toast";
import { useGetIndeedConfigQuery, useUpdateIndeedConfigMutation, type IndeedConfigData, IndeedSearchTarget } from "@/lib/store/api/configsApi";
import { DEFAULT_INDEED_COUNTRIES, IndeedMultiCountryConfig } from "@/types/configs";
import DarkSelect, { LLM_MODEL_OPTIONS } from "./DarkSelect";
import { getApiErrorMessage } from "@/lib/apiError";

const WORK_MODE_OPTIONS = [
  { value: "Remote", label: "Remote" },
  { value: "Hybrid", label: "Hybrid" },
  { value: "On-site", label: "On-site" },
];

const CURRENCY_OPTIONS = [
  { value: "USD", label: "USD ($)" },
  { value: "INR", label: "INR (₹)" },
];

const PERIOD_OPTIONS = [
  { value: "Monthly", label: "Monthly" },
  { value: "Yearly", label: "Yearly" },
];

const INPUT_CLS =
  "w-full px-3.5 py-2 bg-[#121622] border border-white/[0.08] rounded-lg text-[#eef0f5] text-xs focus:border-blue-500/60 focus:outline-none";
const LABEL_CLS = "block text-xs font-medium text-[#a3a9b8] mb-1.5";

// Indeed searches one location at a time: "Mohali, Gurugram; Noida" is three targets.
const splitLocations = (value: string): string[] => {
  const seen = new Set<string>();
  return (value || "")
    .split(/\s*(?:,|;|\s\/\s)\s*/)
    .map((p) => p.trim())
    .filter((p) => p && !seen.has(p.toLowerCase()) && seen.add(p.toLowerCase()));
};

const createTarget = (role = "", location = "", from?: Partial<IndeedSearchTarget>): IndeedSearchTarget => ({
  role,
  location,
  domain: from?.domain,
  country: from?.country,
  countryName: from?.countryName,
  workMode: from?.workMode || "Remote",
  salaryMin: from?.salaryMin || "",
  salaryCurrency: from?.salaryCurrency || "INR",
  salaryPeriod: from?.salaryPeriod || "Monthly",
  customInstructions: from?.customInstructions || "",
  ...(from?.llmModel ? { llmModel: from.llmModel } : {}),
});

type IndeedConfig = IndeedConfigData & {
  multiCountry?: IndeedMultiCountryConfig;
  autoRemoteLocation?: boolean;
  maxJobs?: number;
  fromage?: string;
  radius?: string;
  customUrl?: string;
  salaryMin?: string;
  salaryCurrency?: string;
  salaryPeriod?: string;
  workMode?: string;
  customInstructions?: string;
  minScore?: number;
  llmModel?: string;
  resumeLink?: string;
};

const DEFAULT_INDEED_CONFIG: IndeedConfig = {
  isEnabled: false,
  autoRemoteLocation: true,
  maxJobs: 40,
  multiCountry: {
    enabled: true,
    countries: DEFAULT_INDEED_COUNTRIES,
  },
  role: "Frontend Engineer",
  location: "Remote",
  salaryMin: "100000",
  salaryCurrency: "USD",
  salaryPeriod: "Yearly",
  workMode: "Remote",
  customInstructions: "",
  minScore: 80,
  llmModel: "openai/gpt-oss-120b",
  resumeLink: "",
};

// Saved targets, or (older configs without `searches`) one target per location in the flat role/location.
const targetsFromConfig = (cfg: IndeedConfig): IndeedSearchTarget[] => {
  if (Array.isArray(cfg.searches) && cfg.searches.some((t) => t && (t.role || t.location))) {
    return cfg.searches.map((t) =>
      createTarget(t.role || cfg.role || "", t.location || "", {
        ...t,
        domain: t.domain,
        country: t.country,
        countryName: t.countryName,
        workMode: t.workMode || cfg.workMode,
        salaryMin: t.salaryMin ?? cfg.salaryMin,
        salaryCurrency: t.salaryCurrency || cfg.salaryCurrency,
        salaryPeriod: t.salaryPeriod || cfg.salaryPeriod,
        customInstructions: t.customInstructions ?? cfg.customInstructions,
      })
    );
  }
  const locations = splitLocations(cfg.location || "");
  return (locations.length ? locations : [""]).map((loc) => createTarget(cfg.role || "", loc, cfg));
};

export default function IndeedConfigurator() {
  const { data: fetchedConfig, isLoading } = useGetIndeedConfigQuery();
  const [updateIndeedConfig, { isLoading: isSaving }] = useUpdateIndeedConfigMutation();

  const [savedOverride, setSavedOverride] = useState<IndeedConfig | null>(null);
  const config = useMemo<IndeedConfig>(() => {
    const raw = { ...DEFAULT_INDEED_CONFIG, ...(fetchedConfig || {}), ...(savedOverride || {}) } as IndeedConfig;
    return {
      ...raw,
      multiCountry: raw.multiCountry || { enabled: true, countries: DEFAULT_INDEED_COUNTRIES },
    };
  }, [fetchedConfig, savedOverride]);
  const targets = useMemo<IndeedSearchTarget[]>(() => targetsFromConfig(config), [config]);

  const [isEditing, setIsEditing] = useState(false);
  const [editConfig, setEditConfig] = useState<IndeedConfig>(DEFAULT_INDEED_CONFIG);
  const [editTargets, setEditTargets] = useState<IndeedSearchTarget[]>(() => [createTarget()]);

  const startEditing = () => {
    setEditConfig({ ...config });
    setEditTargets(targets.map((t) => ({ ...t })));
    setIsEditing(true);
  };

  const handleSave = async () => {
    const searches = editTargets
      .map((t) => ({ ...t, role: t.role.trim(), location: t.location.trim() }))
      .filter((t) => t.role || t.location);
    if (searches.length === 0) {
      toast.error("At least one search target (role + location) is required.");
      return;
    }
    const parsedMaxJobs =
      typeof editConfig.maxJobs === "number"
        ? editConfig.maxJobs
        : parseInt(String(editConfig.maxJobs ?? ""), 10) || 40;
    const payload: IndeedConfig = {
      ...editConfig,
      searches,
      maxJobs: parsedMaxJobs,
      autoRemoteLocation: editConfig.autoRemoteLocation !== false,
      multiCountry: editConfig.multiCountry || { enabled: true, countries: DEFAULT_INDEED_COUNTRIES },
      role: searches[0].role,
      location: searches[0].location,
    };
    try {
      await updateIndeedConfig(payload).unwrap();
      setSavedOverride(payload);
      setEditTargets(searches);
      setIsEditing(false);
      toast.success("Indeed config saved");
    } catch (error: unknown) {
      toast.error(getApiErrorMessage(error, "Failed to save configuration"));
    }
  };

  const handleCancel = () => {
    setEditConfig({ ...config });
    setEditTargets(targets);
    setIsEditing(false);
  };

  const updateConfig = (field: keyof IndeedConfig, value: string | number) => {
    setEditConfig(prev => ({ ...prev, [field]: value }));
  };

  const toggleMultiCountry = () => {
    setEditConfig(prev => {
      const current = prev.multiCountry || { enabled: true, countries: DEFAULT_INDEED_COUNTRIES };
      return {
        ...prev,
        multiCountry: {
          ...current,
          enabled: !current.enabled,
        }
      };
    });
  };

  const toggleCountry = (code: string) => {
    setEditConfig(prev => {
      const current = prev.multiCountry || { enabled: true, countries: DEFAULT_INDEED_COUNTRIES };
      const countries = (current.countries || DEFAULT_INDEED_COUNTRIES).map(c =>
        c.code === code ? { ...c, enabled: !c.enabled } : c
      );
      return {
        ...prev,
        multiCountry: {
          ...current,
          countries,
        }
      };
    });
  };

  const addTarget = () =>
    setEditTargets((prev) => [...prev, createTarget(prev[0]?.role || "", "", prev[prev.length - 1])]);

  const removeTarget = (index: number) => {
    if (editTargets.length <= 1) {
      toast.error("You must have at least one search target.");
      return;
    }
    setEditTargets((prev) => prev.filter((_, i) => i !== index));
  };

  const updateTarget = (index: number, field: keyof IndeedSearchTarget, value: string) =>
    setEditTargets((prev) => prev.map((t, i) => (i === index ? { ...t, [field]: value } : t)));

  if (isLoading) {
    return (
      <div className="p-6 bg-[#121622] rounded-2xl border border-white/[0.08] text-[#7a8296] text-xs font-mono flex items-center gap-2">
        <Loader2 className="w-4 h-4 animate-spin text-blue-400" />
        <span>Loading Indeed config</span>
      </div>
    );
  }

  return (
    <div className="bg-[#121622] border border-white/[0.08] rounded-2xl p-5 sm:p-6 space-y-5">
      <ConfigCardHeader
        icon={<Settings2 size={18} strokeWidth={1.5} />}
        iconClassName="bg-[#1a1f2e] border-white/[0.08] text-blue-400"
        title="Indeed search config"
        description="Target role filters and regional portal domains for Indeed scraper runs."
      >
          {/* isEnabled toggle */}
          <div className="flex items-center gap-2 bg-[#0d1018] px-3 py-1.5 rounded-lg border border-white/[0.08]" title="Enable or disable Indeed scraper across the application">
            <span className="text-xs font-medium text-[#a3a9b8]">
              {config.isEnabled ? "Enabled" : "Disabled"}
            </span>
            <button
              onClick={async () => {
                const nextVal = !config.isEnabled;
                const updated: IndeedConfig = { ...config, isEnabled: nextVal };
                setSavedOverride(updated);
                setEditConfig(prev => ({ ...prev, isEnabled: nextVal }));
                try {
                  await updateIndeedConfig(updated).unwrap();
                  toast.success(`Indeed scraper ${nextVal ? "enabled" : "disabled"}`);
                } catch {
                  toast.error("Failed to update status");
                }
              }}
              className={`w-9 h-5 rounded-full transition-colors relative flex items-center cursor-pointer ${config.isEnabled ? 'bg-blue-600' : 'bg-slate-700'}`}
            >
              <div className={`w-3.5 h-3.5 bg-white rounded-full shadow-sm absolute transition-transform ${config.isEnabled ? 'translate-x-4' : 'translate-x-0.5'}`} />
            </button>
          </div>

          {!isEditing ? (
            <button
              onClick={startEditing}
              className="px-3.5 py-1.5 min-h-9 sm:min-h-0 bg-[#1a1f2e] hover:bg-white/[0.08] text-[#eef0f5] border border-white/[0.08] rounded-lg font-medium text-xs transition-colors cursor-pointer"
            >
              Edit rules
            </button>
          ) : (
            <div className="flex gap-2">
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

      {!isEditing ? (
        <div className="space-y-4">
          {/* Multi-Country Status Card */}
          <div className="border border-white/[0.07] rounded-xl bg-[#0d1018] p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Globe size={15} strokeWidth={1.5} className="text-blue-400" />
                <h3 className="text-xs font-medium text-[#eef0f5]">Multi-country international search</h3>
              </div>
              <span className={`px-2 py-0.5 rounded-md text-[11px] font-medium border ${
                config.multiCountry?.enabled
                  ? 'bg-emerald-500/10 text-emerald-300 border-emerald-500/20'
                  : 'bg-[#1a1f2e] text-[#7a8296] border-white/[0.08]'
              }`}>
                {config.multiCountry?.enabled ? 'Active' : 'Disabled'}
              </span>
            </div>

            {config.multiCountry?.enabled ? (
              <div className="space-y-2">
                <p className="text-xs text-[#7a8296]">
                  Searches expand across enabled regional Indeed domains for international remote hiring:
                </p>
                <div className="flex flex-wrap gap-2">
                  {(config.multiCountry?.countries || DEFAULT_INDEED_COUNTRIES).map((c) => (
                    <span
                      key={c.code}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium border ${
                        c.enabled
                          ? 'bg-[#1a1f2e] text-[#eef0f5] border-white/[0.1]'
                          : 'bg-[#121622] text-[#7a8296] border-white/[0.05] line-through opacity-60'
                      }`}
                      title={`${c.name} (${c.domain}) - ${c.enabled ? 'Enabled' : 'Disabled'}`}
                    >
                      <span className="px-1 py-0.2 rounded bg-white/[0.05] font-mono text-[10px] text-[#a3a9b8]">
                        {(c.code || "INTL").toUpperCase()}
                      </span>
                      <span>{c.name}</span>
                      <span className="text-[11px] text-[#7a8296] font-mono">({c.domain})</span>
                    </span>
                  ))}
                </div>
              </div>
            ) : (
              <p className="text-xs text-[#7a8296]">
                Multi-country search is disabled. All searches run exclusively on the primary portal (in.indeed.com).
              </p>
            )}
          </div>

          <div className="space-y-3">
            <div className="flex items-center gap-2">
              <Layers size={15} strokeWidth={1.5} className="text-blue-400" />
              <h3 className="text-xs font-medium text-[#eef0f5] tabular-nums">Search targets ({targets.length})</h3>
              <span className="text-xs text-[#7a8296]">Indeed searches one location at a time.</span>
            </div>
            {targets.map((t, idx) => (
              <div key={idx} className="border border-white/[0.07] rounded-xl bg-[#0d1018] p-4 flex flex-wrap items-center gap-x-4 gap-y-2">
                <span className="w-6 h-6 rounded-md bg-[#1a1f2e] text-[#a3a9b8] border border-white/[0.08] text-xs font-mono tabular-nums flex items-center justify-center">{idx + 1}</span>
                <h4 className="font-medium text-[#eef0f5] text-sm">{t.role || <span className="text-[#7a8296] font-normal">Role not set</span>}</h4>
                <span className="flex items-center gap-1.5 text-xs font-medium text-[#a3a9b8]">
                  <MapPin size={13} strokeWidth={1.5} className="text-[#7a8296]" />
                  {t.location || <span className="text-[#7a8296] font-normal">Not set</span>}
                </span>
                <span className="px-2 py-0.5 rounded-md text-[11px] font-medium border bg-[#1a1f2e] text-[#a3a9b8] border-white/[0.08]">{t.workMode || "Remote"}</span>
                <span className="flex items-center gap-1 text-xs font-mono tabular-nums text-emerald-400">
                  <DollarSign size={13} strokeWidth={1.5} />
                  {t.salaryCurrency === "INR" ? "₹" : "$"}{parseInt(t.salaryMin || "0").toLocaleString()} / {t.salaryPeriod}
                </span>
                {t.customInstructions ? (
                  <p className="w-full text-xs text-[#7a8296] truncate" title={t.customInstructions}>{t.customInstructions}</p>
                ) : null}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-[repeat(auto-fit,minmax(11rem,1fr))] gap-3">
            <div className="border border-white/[0.07] p-3.5 rounded-xl bg-[#0d1018]">
              <p className="text-[11px] text-[#7a8296] mb-1">AI LLM model</p>
              <h3 className="font-medium text-[#eef0f5] font-mono text-xs truncate">{config.llmModel || "openai/gpt-oss-120b"}</h3>
            </div>
            <div className="border border-white/[0.07] p-3.5 rounded-xl bg-[#0d1018]">
              <p className="text-[11px] text-[#7a8296] mb-1">Min score threshold</p>
              <h3 className="font-semibold text-emerald-400 font-mono tabular-nums text-sm">{config.minScore || 80} / 100</h3>
            </div>
            <div className="border border-white/[0.07] p-3.5 rounded-xl bg-[#0d1018]">
              <p className="text-[11px] text-[#7a8296] mb-1">Max scraped jobs</p>
              <h3 className="font-semibold text-[#eef0f5] font-mono tabular-nums text-sm">{config.maxJobs || 40} jobs</h3>
            </div>
            <div className="border border-white/[0.07] p-3.5 rounded-xl bg-[#0d1018]">
              <p className="text-[11px] text-[#7a8296] mb-1">Remote auto-filter</p>
              <h3 className={`font-medium text-xs font-mono ${config.autoRemoteLocation !== false ? 'text-emerald-400' : 'text-[#7a8296]'}`}>
                {config.autoRemoteLocation !== false ? 'Enabled (&l=Remote)' : 'Disabled'}
              </h3>
            </div>
          </div>

          <div className="border border-white/[0.07] p-3.5 rounded-xl bg-[#0d1018]">
            <p className="text-[11px] text-[#7a8296] mb-1">Filtering &amp; match instructions</p>
            <p className="text-xs text-[#a3a9b8] leading-relaxed">{config.customInstructions || "None provided"}</p>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          {/* Multi-Country Edit Card */}
          <div className="border border-white/[0.08] rounded-xl bg-[#0d1018] p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap gap-2 items-center justify-between border-b border-white/[0.06] pb-3">
              <div className="flex items-center gap-2">
                <Globe size={15} strokeWidth={1.5} className="text-blue-400" />
                <h4 className="font-medium text-[#eef0f5] text-sm">Multi-country international search</h4>
              </div>
              <div className="flex items-center gap-2 bg-[#121622] px-3 py-1 rounded-lg border border-white/[0.08]">
                <span className="text-xs font-medium text-[#a3a9b8]">
                  {editConfig.multiCountry?.enabled ? "Enabled" : "Disabled"}
                </span>
                <button
                  type="button"
                  onClick={toggleMultiCountry}
                  className={`w-9 h-5 rounded-full transition-colors relative flex items-center ${
                    editConfig.multiCountry?.enabled ? 'bg-blue-600' : 'bg-slate-700'
                  }`}
                >
                  <div className={`w-3.5 h-3.5 bg-white rounded-full shadow-sm absolute transition-transform ${
                    editConfig.multiCountry?.enabled ? 'translate-x-4' : 'translate-x-0.5'
                  }`} />
                </button>
              </div>
            </div>

            <p className="text-xs text-slate-400 leading-relaxed">
              When enabled, each target search is queried across enabled regional Indeed domains (e.g. UAE, UK, US, Canada) to discover international remote jobs. You can toggle individual countries below.
            </p>

            {editConfig.multiCountry?.enabled && (
              <div className="space-y-3 pt-1">
                <div className="flex items-center justify-between">
                  <span className={LABEL_CLS}>Regional Portals & Domains</span>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setEditConfig(prev => ({
                          ...prev,
                          multiCountry: {
                            ...(prev.multiCountry || { enabled: true, countries: DEFAULT_INDEED_COUNTRIES }),
                            countries: (prev.multiCountry?.countries || DEFAULT_INDEED_COUNTRIES).map(c => ({ ...c, enabled: true }))
                          }
                        }));
                      }}
                      className="text-[11px] text-blue-400 hover:text-blue-300 font-semibold underline"
                    >
                      Enable All
                    </button>
                    <span className="text-slate-600">•</span>
                    <button
                      type="button"
                      onClick={() => {
                        setEditConfig(prev => ({
                          ...prev,
                          multiCountry: {
                            enabled: true,
                            countries: DEFAULT_INDEED_COUNTRIES
                          }
                        }));
                      }}
                      className="text-[11px] text-slate-400 hover:text-slate-300 font-semibold underline"
                    >
                      Reset Default
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-2.5">
                  {(editConfig.multiCountry?.countries || DEFAULT_INDEED_COUNTRIES).map((c) => (
                    <button
                      type="button"
                      key={c.code}
                      onClick={() => toggleCountry(c.code)}
                      className={`flex items-center justify-between p-3 rounded-lg border text-left transition-colors cursor-pointer ${
                        c.enabled
                          ? 'bg-blue-500/10 border-blue-500/40 text-[#eef0f5]'
                          : 'bg-[#121622] border-white/[0.06] text-[#7a8296] hover:border-white/[0.12]'
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="px-1.5 py-0.5 rounded bg-[#1a1f2e] font-mono text-[10px] text-[#a3a9b8]">
                          {(c.code || "INTL").toUpperCase()}
                        </span>
                        <div className="min-w-0">
                          <p className="text-xs font-medium truncate">{c.name}</p>
                          <p className="text-[11px] text-[#7a8296] font-mono truncate">{c.domain}</p>
                        </div>
                      </div>
                      <div className={`w-4 h-4 rounded flex items-center justify-center text-[10px] font-medium border ml-2 shrink-0 ${
                        c.enabled
                          ? 'bg-blue-600 border-blue-500 text-white'
                          : 'border-white/[0.1] bg-[#1a1f2e] text-transparent'
                      }`}>
                        ✓
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="space-y-4">
            <div className="flex flex-wrap gap-2 justify-between items-center">
              <div className="flex items-center gap-2">
                <Layers size={15} strokeWidth={1.5} className="text-blue-400" />
                <h3 className="text-xs font-medium text-[#eef0f5] tabular-nums">Search targets ({editTargets.length})</h3>
              </div>
              <button
                type="button"
                onClick={addTarget}
                className="px-3 py-1.5 bg-[#1a1f2e] hover:bg-white/[0.08] text-[#eef0f5] border border-white/[0.08] rounded-lg font-medium text-xs flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <Plus size={13} strokeWidth={1.5} /> Add location target
              </button>
            </div>

            {editTargets.map((t, idx) => (
              <div key={idx} className="border border-white/[0.08] rounded-xl bg-[#0d1018] p-4 sm:p-5 space-y-4">
                <div className="flex flex-wrap gap-2 items-center justify-between border-b border-white/[0.06] pb-3">
                  <div className="flex items-center gap-2">
                    <span className="w-6 h-6 rounded-md bg-[#1a1f2e] text-[#a3a9b8] border border-white/[0.08] text-xs font-mono tabular-nums flex items-center justify-center">{idx + 1}</span>
                    <h4 className="font-medium text-[#eef0f5] text-sm">Search target {idx + 1} {t.location ? `(${t.location})` : ""}</h4>
                  </div>
                  <button
                    type="button"
                    onClick={() => removeTarget(idx)}
                    className="p-1.5 text-[#7a8296] hover:text-rose-400 hover:bg-rose-500/10 rounded-lg transition-colors cursor-pointer"
                    title="Remove this target"
                  >
                    <Trash2 size={14} strokeWidth={1.5} />
                  </button>
                </div>

                <div className="grid grid-cols-[repeat(auto-fit,minmax(11rem,1fr))] gap-4">
                  <div>
                    <label className={LABEL_CLS}>Target role</label>
                    <input type="text" value={t.role} onChange={(e) => updateTarget(idx, "role", e.target.value)} className={INPUT_CLS} />
                  </div>
                  <div>
                    <label className={LABEL_CLS}>Location (one city)</label>
                    <input type="text" value={t.location} onChange={(e) => updateTarget(idx, "location", e.target.value)} className={INPUT_CLS} placeholder="e.g. Gurugram" />
                  </div>
                </div>

                <div className="grid grid-cols-[repeat(auto-fit,minmax(11rem,1fr))] gap-4">
                  <div>
                    <label className={LABEL_CLS}>Work mode</label>
                    <DarkSelect options={WORK_MODE_OPTIONS} value={t.workMode || "Remote"} onChange={(val) => updateTarget(idx, "workMode", val)} accentColor="blue" />
                  </div>
                  <div>
                    <label className={LABEL_CLS}>Min salary</label>
                    <div className="flex gap-2">
                      <div className="w-1/4">
                        <DarkSelect options={CURRENCY_OPTIONS} value={t.salaryCurrency || "INR"} onChange={(val) => updateTarget(idx, "salaryCurrency", val)} accentColor="blue" compact />
                      </div>
                      <input type="number" value={t.salaryMin || ""} onChange={(e) => updateTarget(idx, "salaryMin", e.target.value)} className="w-1/2 px-3.5 py-2 bg-[#121622] border border-white/[0.08] rounded-lg text-[#eef0f5] text-xs focus:border-blue-500/60 focus:outline-none tabular-nums" />
                      <div className="w-1/4">
                        <DarkSelect options={PERIOD_OPTIONS} value={t.salaryPeriod || "Monthly"} onChange={(val) => updateTarget(idx, "salaryPeriod", val)} accentColor="blue" compact />
                      </div>
                    </div>
                  </div>
                </div>

                <div>
                  <label className={LABEL_CLS}>Target evaluation instructions (optional)</label>
                  <textarea
                    value={t.customInstructions || ""}
                    onChange={(e) => updateTarget(idx, "customInstructions", e.target.value)}
                    className="w-full px-3.5 py-2 bg-[#121622] border border-white/[0.08] rounded-lg text-[#eef0f5] text-xs focus:border-blue-500/60 focus:outline-none min-h-[60px]"
                    placeholder="Overrides the common instructions below for this target."
                  />
                </div>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-[repeat(auto-fit,minmax(11rem,1fr))] gap-4">
            <div>
              <label className={LABEL_CLS}>Max age (days)</label>
              <input type="number" value={editConfig.fromage} onChange={(e) => updateConfig("fromage", e.target.value)} className={INPUT_CLS} />
            </div>
            <div>
              <label className={LABEL_CLS}>Radius (miles)</label>
              <input type="number" value={editConfig.radius} onChange={(e) => updateConfig("radius", e.target.value)} className={INPUT_CLS} />
            </div>
            <div>
              <label className={LABEL_CLS}>Max scraped jobs</label>
              <input
                type="number"
                min="1"
                value={editConfig.maxJobs || 40}
                onChange={(e) => updateConfig("maxJobs", parseInt(e.target.value) || 40)}
                className={INPUT_CLS}
              />
            </div>
            <div>
              <label className={LABEL_CLS}>Auto &l=Remote for remote roles</label>
              <button
                type="button"
                onClick={() => setEditConfig(prev => ({ ...prev, autoRemoteLocation: !(prev.autoRemoteLocation !== false) }))}
                className={`w-full py-2 px-3 rounded-lg border text-xs font-medium flex items-center justify-between transition-colors cursor-pointer ${
                  editConfig.autoRemoteLocation !== false
                    ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                    : 'bg-[#121622] border-white/[0.08] text-[#a3a9b8]'
                }`}
              >
                <span>{editConfig.autoRemoteLocation !== false ? 'Active (&l=Remote)' : 'Disabled'}</span>
                <span className="text-xs">✓</span>
              </button>
            </div>
          </div>

          <div className="pt-3 border-t border-white/[0.06] space-y-4">
            <div className="grid grid-cols-[repeat(auto-fit,minmax(11rem,1fr))] gap-4">
              <div>
                <label className={LABEL_CLS}>AI model</label>
                <DarkSelect
                  options={LLM_MODEL_OPTIONS}
                  value={editConfig.llmModel || "openai/gpt-oss-120b"}
                  onChange={(val) => updateConfig("llmModel", val)}
                  accentColor="blue"
                  isSearchable
                />
              </div>
              <div>
                <label className={LABEL_CLS}>Min score threshold (0–100)</label>
                <input
                  type="number"
                  min="0" max="100"
                  value={editConfig.minScore || 80}
                  onChange={(e) => updateConfig("minScore", parseInt(e.target.value) || 0)}
                  className={INPUT_CLS}
                />
              </div>
            </div>

            <div>
              <label className={LABEL_CLS}>Common evaluation instructions</label>
              <textarea
                value={editConfig.customInstructions || ""}
                onChange={(e) => updateConfig("customInstructions", e.target.value)}
                className="w-full px-3.5 py-2 bg-[#121622] border border-white/[0.08] rounded-lg text-[#eef0f5] text-xs focus:border-blue-500/60 focus:outline-none min-h-[90px]"
                placeholder="e.g. Ignore roles requiring 10+ years; prioritize Next.js and Python stack"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
