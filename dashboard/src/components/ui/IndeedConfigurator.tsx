"use client";

import ConfigCardHeader from "./ConfigCardHeader";
import { useState, useEffect } from "react";
import { Settings2, Save, X, Plus, Trash2, MapPin, DollarSign, Layers, Globe } from "lucide-react";
import toast from "react-hot-toast";
import { useGetIndeedConfigQuery, useUpdateIndeedConfigMutation, IndeedSearchTarget } from "@/lib/store/api/configsApi";
import { DEFAULT_INDEED_COUNTRIES, IndeedMultiCountryConfig } from "@/types/configs";
import DarkSelect, { LLM_MODEL_OPTIONS } from "./DarkSelect";

const COUNTRY_FLAGS: Record<string, string> = {
  in: "🇮🇳",
  ae: "🇦🇪",
  uk: "🇬🇧",
  us: "🇺🇸",
  ca: "🇨🇦",
  de: "🇩🇪",
  sg: "🇸🇬",
  au: "🇦🇺",
};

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
  "w-full px-4 py-2.5 bg-slate-950 border border-slate-800 rounded-2xl text-slate-100 text-xs focus:ring-2 focus:ring-blue-500 focus:outline-none";
const LABEL_CLS = "block text-xs font-bold uppercase tracking-wider text-slate-400 mb-1";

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

interface IndeedConfig {
  isEnabled?: boolean;
  searches?: IndeedSearchTarget[];
  multiCountry?: IndeedMultiCountryConfig;
  autoRemoteLocation?: boolean;
  maxJobs?: number;
  role: string;
  location: string;
  fromage?: string;
  radius?: string;
  customUrl?: string;
  salaryMin: string;
  salaryCurrency: string;
  salaryPeriod: string;
  workMode: string;
  customInstructions?: string;
  minScore?: number;
  llmModel?: string;
  resumeLink?: string;
  [key: string]: any;
}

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

  const [config, setConfig] = useState<IndeedConfig>({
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
    resumeLink: ""
  });

  const [targets, setTargets] = useState<IndeedSearchTarget[]>([createTarget()]);
  const [isEditing, setIsEditing] = useState(false);
  const [editConfig, setEditConfig] = useState<IndeedConfig>(config);
  const [editTargets, setEditTargets] = useState<IndeedSearchTarget[]>(targets);

  useEffect(() => {
    if (fetchedConfig) {
      const t = targetsFromConfig(fetchedConfig as any);
      const conf = {
        ...(fetchedConfig as any),
        multiCountry: (fetchedConfig as any).multiCountry || {
          enabled: true,
          countries: DEFAULT_INDEED_COUNTRIES,
        },
      };
      setConfig(conf);
      setEditConfig(conf);
      setTargets(t);
      setEditTargets(t);
    }
  }, [fetchedConfig]);

  const handleSave = async () => {
    const searches = editTargets
      .map((t) => ({ ...t, role: t.role.trim(), location: t.location.trim() }))
      .filter((t) => t.role || t.location);
    if (searches.length === 0) {
      toast.error("At least one search target (role + location) is required.");
      return;
    }
    const payload = {
      ...editConfig,
      searches,
      maxJobs: typeof editConfig.maxJobs === "number" ? editConfig.maxJobs : (parseInt(editConfig.maxJobs as any) || 40),
      autoRemoteLocation: editConfig.autoRemoteLocation !== false,
      multiCountry: editConfig.multiCountry || { enabled: true, countries: DEFAULT_INDEED_COUNTRIES },
      role: searches[0].role,
      location: searches[0].location
    };
    try {
      await updateIndeedConfig(payload as any).unwrap();
      setConfig(payload);
      setTargets(searches);
      setEditTargets(searches);
      setIsEditing(false);
      toast.success("Indeed config saved!");
    } catch (error: any) {
      toast.error(error?.data?.error || "Failed to save configuration.");
    }
  };

  const handleCancel = () => {
    setEditConfig(config);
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

  if (isLoading) return <div className="p-6 bg-slate-900/80 rounded-3xl border border-slate-800 text-slate-400 text-xs font-mono">Loading Indeed Config...</div>;

  return (
    <div className="bg-slate-900/80 border border-slate-800/80 rounded-3xl p-6 shadow-xl space-y-6">
      <ConfigCardHeader
        icon={<Settings2 size={20} />}
        iconClassName="bg-blue-500/10 border-blue-500/20 text-blue-400"
        title="Indeed Search Config"
        description="Set target role filters and criteria for Indeed scraper runs."
      >
          {/* isEnabled toggle */}
          <div className="flex items-center gap-2 bg-slate-950 px-3 py-1.5 rounded-full border border-slate-800" title="Enable or disable Indeed scraper across the application">
            <span className="text-xs font-semibold text-slate-300">
              {config.isEnabled ? "Enabled" : "Disabled"}
            </span>
            <button
              onClick={async () => {
                const nextVal = !config.isEnabled;
                setConfig(prev => ({ ...prev, isEnabled: nextVal }));
                setEditConfig(prev => ({ ...prev, isEnabled: nextVal }));
                try {
                  await updateIndeedConfig({ ...config, isEnabled: nextVal } as any).unwrap();
                  toast.success(`Indeed scraper ${nextVal ? "enabled" : "disabled"}`);
                } catch {
                  toast.error("Failed to update status");
                }
              }}
              className={`w-9 h-5 rounded-full transition-colors relative flex items-center ${config.isEnabled ? 'bg-blue-600' : 'bg-slate-700'}`}
            >
              <div className={`w-3.5 h-3.5 bg-white rounded-full shadow-sm absolute transition-transform ${config.isEnabled ? 'translate-x-4' : 'translate-x-0.5'}`} />
            </button>
          </div>

          {!isEditing ? (
            <button
              onClick={() => setIsEditing(true)}
              className="px-4 py-1.5 min-h-9 sm:min-h-0 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 rounded-full font-semibold text-xs transition-all active:scale-95"
            >
              Edit Rules
            </button>
          ) : (
            <div className="flex gap-2">
              <button
                onClick={handleCancel}
                disabled={isSaving}
                className="px-3.5 py-1.5 border border-slate-700 hover:bg-slate-800 text-slate-300 rounded-full font-semibold text-xs flex items-center gap-1.5"
              >
                <X size={14} /> Cancel
              </button>
              <button
                onClick={handleSave}
                disabled={isSaving}
                className="px-4 py-1.5 bg-blue-600 hover:bg-blue-500 text-white rounded-full font-semibold text-xs flex items-center gap-1.5 uppercase tracking-wider shadow-lg shadow-blue-600/30 active:scale-95 transition-all"
              >
                <Save size={14} /> {isSaving ? "Saving..." : "Save Rules"}
              </button>
            </div>
          )}
      </ConfigCardHeader>

      {!isEditing ? (
        <div className="space-y-4">
          {/* Multi-Country Status Card */}
          <div className="border border-slate-800/80 rounded-2xl bg-slate-950/60 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Globe size={16} className="text-blue-400" />
                <h3 className="text-xs font-bold text-slate-200 uppercase tracking-wider">Multi-Country International Search</h3>
              </div>
              <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${
                config.multiCountry?.enabled
                  ? 'bg-emerald-500/10 text-emerald-300 border-emerald-500/20'
                  : 'bg-slate-800 text-slate-400 border-slate-700'
              }`}>
                {config.multiCountry?.enabled ? 'Active' : 'Disabled'}
              </span>
            </div>

            {config.multiCountry?.enabled ? (
              <div className="space-y-2">
                <p className="text-[11px] text-slate-400">
                  Searches expand automatically across active national Indeed portals for international remote hiring:
                </p>
                <div className="flex flex-wrap gap-2">
                  {(config.multiCountry?.countries || DEFAULT_INDEED_COUNTRIES).map((c) => (
                    <span
                      key={c.code}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-xs font-medium border ${
                        c.enabled
                          ? 'bg-blue-950/60 text-blue-200 border-blue-800/80 shadow-sm'
                          : 'bg-slate-900/40 text-slate-500 border-slate-800 line-through opacity-60'
                      }`}
                      title={`${c.name} (${c.domain}) - ${c.enabled ? 'Enabled' : 'Disabled'}`}
                    >
                      <span>{COUNTRY_FLAGS[c.code] || '🌐'}</span>
                      <span>{c.name}</span>
                      <span className="text-[10px] text-slate-400 font-mono">({c.domain})</span>
                    </span>
                  ))}
                </div>
              </div>
            ) : (
              <p className="text-xs text-slate-500 italic">
                Multi-country search is disabled. All searches run exclusively on the primary portal (in.indeed.com).
              </p>
            )}
          </div>

          <div className="space-y-3">
            <div className="flex items-center gap-2">
              <Layers size={16} className="text-blue-400" />
              <h3 className="text-xs font-bold text-slate-200 uppercase tracking-wider">Search Targets ({targets.length})</h3>
              <span className="text-[11px] text-slate-500">Indeed searches one location at a time.</span>
            </div>
            {targets.map((t, idx) => (
              <div key={idx} className="border border-slate-800/80 rounded-2xl bg-slate-950/60 p-4 flex flex-wrap items-center gap-x-5 gap-y-2">
                <span className="w-6 h-6 rounded-full bg-blue-500/20 text-blue-300 border border-blue-500/30 text-xs font-bold flex items-center justify-center">{idx + 1}</span>
                <h4 className="font-bold text-white text-sm">{t.role || <span className="text-slate-500 italic font-normal">Role not set</span>}</h4>
                <span className="flex items-center gap-1.5 text-xs font-semibold text-slate-200">
                  <MapPin size={14} className="text-slate-400" />
                  {t.location || <span className="text-slate-500 italic font-normal">Not set</span>}
                </span>
                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold border bg-blue-500/10 text-blue-300 border-blue-500/20">{t.workMode || "Remote"}</span>
                <span className="flex items-center gap-1 text-xs font-semibold text-emerald-400">
                  <DollarSign size={14} />
                  {t.salaryCurrency === "INR" ? "₹" : "$"}{parseInt(t.salaryMin || "0").toLocaleString()} / {t.salaryPeriod}
                </span>
                {t.customInstructions ? (
                  <p className="w-full text-[11px] text-slate-400 italic truncate" title={t.customInstructions}>{t.customInstructions}</p>
                ) : null}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-[repeat(auto-fit,minmax(11rem,1fr))] gap-4">
            <div className="border border-slate-800/80 p-4 rounded-2xl bg-slate-950/60">
              <p className="text-[10px] font-semibold text-slate-500 mb-1 uppercase tracking-wider">AI LLM Model</p>
              <h3 className="font-bold text-cyan-300 text-sm">{config.llmModel || "openai/gpt-oss-120b"}</h3>
            </div>
            <div className="border border-slate-800/80 p-4 rounded-2xl bg-slate-950/60">
              <p className="text-[10px] font-semibold text-slate-500 mb-1 uppercase tracking-wider">Min Score Threshold</p>
              <h3 className="font-bold text-emerald-400 text-sm">{config.minScore || 80} / 100</h3>
            </div>
            <div className="border border-slate-800/80 p-4 rounded-2xl bg-slate-950/60">
              <p className="text-[10px] font-semibold text-slate-500 mb-1 uppercase tracking-wider">Max Scraped Jobs</p>
              <h3 className="font-bold text-blue-400 text-sm">{config.maxJobs || 40} jobs</h3>
            </div>
            <div className="border border-slate-800/80 p-4 rounded-2xl bg-slate-950/60">
              <p className="text-[10px] font-semibold text-slate-500 mb-1 uppercase tracking-wider">Remote Auto-Filter</p>
              <h3 className={`font-bold text-sm ${config.autoRemoteLocation !== false ? 'text-emerald-400' : 'text-slate-400'}`}>
                {config.autoRemoteLocation !== false ? 'Enabled (&l=Remote)' : 'Disabled'}
              </h3>
            </div>
          </div>

          <div className="border border-slate-800/80 p-4 rounded-2xl bg-slate-950/60">
            <p className="text-[10px] font-semibold text-slate-500 mb-1 uppercase tracking-wider">Filtering & Match Instructions</p>
            <p className="text-xs text-slate-300 leading-relaxed italic">{config.customInstructions || "None provided"}</p>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          {/* Multi-Country Edit Card */}
          <div className="border border-slate-800 rounded-3xl bg-slate-950/90 p-5 space-y-4 shadow-inner">
            <div className="flex flex-wrap gap-2 items-center justify-between border-b border-slate-800 pb-3">
              <div className="flex items-center gap-2">
                <Globe size={16} className="text-blue-400" />
                <h4 className="font-bold text-white text-sm">Multi-Country International Search</h4>
              </div>
              <div className="flex items-center gap-2 bg-slate-900 px-3 py-1 rounded-full border border-slate-800">
                <span className="text-xs font-semibold text-slate-300">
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
                      className={`flex items-center justify-between p-3 rounded-2xl border text-left transition-all ${
                        c.enabled
                          ? 'bg-blue-950/40 border-blue-500/50 text-white shadow-sm'
                          : 'bg-slate-900/40 border-slate-800 text-slate-500 hover:border-slate-700'
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="text-base">{COUNTRY_FLAGS[c.code] || '🌐'}</span>
                        <div className="min-w-0">
                          <p className="text-xs font-bold truncate">{c.name}</p>
                          <p className="text-[10px] text-slate-400 font-mono truncate">{c.domain}</p>
                        </div>
                      </div>
                      <div className={`w-4 h-4 rounded-md flex items-center justify-center text-[10px] font-bold border ml-2 shrink-0 ${
                        c.enabled
                          ? 'bg-blue-600 border-blue-400 text-white'
                          : 'border-slate-700 bg-slate-800 text-transparent'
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
                <Layers size={16} className="text-blue-400" />
                <h3 className="text-xs font-bold text-slate-200 uppercase tracking-wider">Search Targets ({editTargets.length})</h3>
              </div>
              <button
                type="button"
                onClick={addTarget}
                className="px-3 py-1.5 bg-blue-600/20 hover:bg-blue-600/30 text-blue-300 border border-blue-500/30 rounded-full font-semibold text-xs flex items-center gap-1.5 transition-all active:scale-95"
              >
                <Plus size={14} /> Add Location Target
              </button>
            </div>

            {editTargets.map((t, idx) => (
              <div key={idx} className="border border-slate-800 rounded-3xl bg-slate-950/90 p-5 space-y-4 shadow-inner">
                <div className="flex flex-wrap gap-2 items-center justify-between border-b border-slate-800 pb-3">
                  <div className="flex items-center gap-2">
                    <span className="w-6 h-6 rounded-full bg-blue-600/30 text-blue-300 border border-blue-500/40 text-xs font-bold flex items-center justify-center">{idx + 1}</span>
                    <h4 className="font-bold text-white text-sm">Search Target #{idx + 1} {t.location ? `(${t.location})` : ""}</h4>
                  </div>
                  <button
                    type="button"
                    onClick={() => removeTarget(idx)}
                    className="p-1.5 text-slate-500 hover:text-red-400 hover:bg-red-500/10 rounded-full transition-colors"
                    title="Remove this target"
                  >
                    <Trash2 size={15} />
                  </button>
                </div>

                <div className="grid grid-cols-[repeat(auto-fit,minmax(11rem,1fr))] gap-4">
                  <div>
                    <label className={LABEL_CLS}>Target Role</label>
                    <input type="text" value={t.role} onChange={(e) => updateTarget(idx, "role", e.target.value)} className={INPUT_CLS} />
                  </div>
                  <div>
                    <label className={LABEL_CLS}>Location (one city)</label>
                    <input type="text" value={t.location} onChange={(e) => updateTarget(idx, "location", e.target.value)} className={INPUT_CLS} placeholder="e.g. Gurugram" />
                  </div>
                </div>

                <div className="grid grid-cols-[repeat(auto-fit,minmax(11rem,1fr))] gap-4">
                  <div>
                    <label className={LABEL_CLS}>Work Mode</label>
                    <DarkSelect options={WORK_MODE_OPTIONS} value={t.workMode || "Remote"} onChange={(val) => updateTarget(idx, "workMode", val)} accentColor="blue" />
                  </div>
                  <div>
                    <label className={LABEL_CLS}>Min Salary</label>
                    <div className="flex gap-2">
                      <div className="w-1/4">
                        <DarkSelect options={CURRENCY_OPTIONS} value={t.salaryCurrency || "INR"} onChange={(val) => updateTarget(idx, "salaryCurrency", val)} accentColor="blue" compact />
                      </div>
                      <input type="number" value={t.salaryMin || ""} onChange={(e) => updateTarget(idx, "salaryMin", e.target.value)} className="w-1/2 px-4 py-2.5 bg-slate-950 border border-slate-800 rounded-2xl text-slate-100 text-xs focus:ring-2 focus:ring-blue-500 focus:outline-none" />
                      <div className="w-1/4">
                        <DarkSelect options={PERIOD_OPTIONS} value={t.salaryPeriod || "Monthly"} onChange={(val) => updateTarget(idx, "salaryPeriod", val)} accentColor="blue" compact />
                      </div>
                    </div>
                  </div>
                </div>

                <div>
                  <label className={LABEL_CLS}>Target Evaluation Instructions (optional)</label>
                  <textarea
                    value={t.customInstructions || ""}
                    onChange={(e) => updateTarget(idx, "customInstructions", e.target.value)}
                    className="w-full px-4 py-2.5 bg-slate-950 border border-slate-800 rounded-2xl text-slate-100 text-xs focus:ring-2 focus:ring-blue-500 focus:outline-none min-h-[60px]"
                    placeholder="Overrides the common instructions below for this target."
                  />
                </div>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-[repeat(auto-fit,minmax(11rem,1fr))] gap-4">
            <div>
              <label className={LABEL_CLS}>Max Age (Days)</label>
              <input type="number" value={editConfig.fromage} onChange={(e) => updateConfig("fromage", e.target.value)} className={INPUT_CLS} />
            </div>
            <div>
              <label className={LABEL_CLS}>Radius (Miles)</label>
              <input type="number" value={editConfig.radius} onChange={(e) => updateConfig("radius", e.target.value)} className={INPUT_CLS} />
            </div>
            <div>
              <label className={LABEL_CLS}>Max Scraped Jobs</label>
              <input
                type="number"
                min="1"
                value={editConfig.maxJobs || 40}
                onChange={(e) => updateConfig("maxJobs", parseInt(e.target.value) || 40)}
                className={INPUT_CLS}
              />
            </div>
            <div>
              <label className={LABEL_CLS}>Auto &l=Remote for Remote Roles</label>
              <button
                type="button"
                onClick={() => setEditConfig(prev => ({ ...prev, autoRemoteLocation: !(prev.autoRemoteLocation !== false) }))}
                className={`w-full py-2.5 px-3 rounded-2xl border text-xs font-semibold flex items-center justify-between transition-colors ${
                  editConfig.autoRemoteLocation !== false
                    ? 'bg-emerald-950/40 border-emerald-500/50 text-emerald-300'
                    : 'bg-slate-950 border-slate-800 text-slate-400'
                }`}
              >
                <span>{editConfig.autoRemoteLocation !== false ? 'Active (&l=Remote)' : 'Disabled'}</span>
                <span className="text-xs">✓</span>
              </button>
            </div>
          </div>

          <div className="pt-3 border-t border-slate-800 space-y-4">
            <div className="grid grid-cols-[repeat(auto-fit,minmax(11rem,1fr))] gap-4">
              <div>
                <label className={LABEL_CLS}>AI Model</label>
                <DarkSelect
                  options={LLM_MODEL_OPTIONS}
                  value={editConfig.llmModel || "openai/gpt-oss-120b"}
                  onChange={(val) => updateConfig("llmModel", val)}
                  accentColor="blue"
                  isSearchable
                />
              </div>
              <div>
                <label className={LABEL_CLS}>Min Score Threshold (0-100)</label>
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
              <label className={LABEL_CLS}>Common Evaluation Instructions</label>
              <textarea
                value={editConfig.customInstructions || ""}
                onChange={(e) => updateConfig("customInstructions", e.target.value)}
                className="w-full px-4 py-2.5 bg-slate-950 border border-slate-800 rounded-2xl text-slate-100 text-xs focus:ring-2 focus:ring-blue-500 focus:outline-none min-h-[90px]"
                placeholder="e.g. Ignore roles requiring 10+ years. Prioritize Next.js and Python stack."
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
