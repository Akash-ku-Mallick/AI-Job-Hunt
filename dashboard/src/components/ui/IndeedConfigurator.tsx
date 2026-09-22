"use client";

import { useState, useEffect } from "react";
import { Settings2, Save, X } from "lucide-react";
import toast from "react-hot-toast";
import { useGetIndeedConfigQuery, useUpdateIndeedConfigMutation } from "@/lib/store/api/configsApi";

interface IndeedConfig {
  isEnabled?: boolean;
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

export default function IndeedConfigurator() {
  const { data: fetchedConfig, isLoading } = useGetIndeedConfigQuery();
  const [updateIndeedConfig, { isLoading: isSaving }] = useUpdateIndeedConfigMutation();

  const [config, setConfig] = useState<IndeedConfig>({
    isEnabled: false,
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

  const [isEditing, setIsEditing] = useState(false);
  const [editConfig, setEditConfig] = useState<IndeedConfig>(config);

  useEffect(() => {
    if (fetchedConfig) {
      setConfig(fetchedConfig as any);
      setEditConfig(fetchedConfig as any);
    }
  }, [fetchedConfig]);

  const handleSave = async () => {
    try {
      await updateIndeedConfig(editConfig as any).unwrap();
      setConfig(editConfig);
      setIsEditing(false);
      toast.success("Indeed config saved!");
    } catch (error: any) {
      toast.error(error?.data?.error || "Failed to save configuration.");
    }
  };

  const handleCancel = () => {
    setEditConfig(config);
    setIsEditing(false);
  };

  const updateConfig = (field: keyof IndeedConfig, value: string | number) => {
    setEditConfig(prev => ({ ...prev, [field]: value }));
  };

  if (isLoading) return <div className="p-6 bg-slate-900/80 rounded-3xl border border-slate-800 text-slate-400 text-xs font-mono">Loading Indeed Config...</div>;

  return (
    <div className="bg-slate-900/80 border border-slate-800/80 rounded-3xl p-6 shadow-xl space-y-6">
      <div className="flex justify-between items-center border-b border-slate-800 pb-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-blue-500/10 border border-blue-500/20 text-blue-400 flex items-center justify-center">
            <Settings2 size={20} />
          </div>
          <div>
            <h2 className="text-lg font-bold text-white tracking-tight">Indeed Search Config</h2>
            <p className="text-xs text-slate-400">Set target role filters and criteria for Indeed scraper runs.</p>
          </div>
        </div>

        <div className="flex items-center gap-3">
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
              className="px-4 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 rounded-full font-semibold text-xs transition-all active:scale-95"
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
        </div>
      </div>

      {!isEditing ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="border border-slate-800/80 p-4 rounded-2xl bg-slate-950/60">
            <p className="text-[10px] font-semibold text-slate-500 mb-1 uppercase tracking-wider">Target Role</p>
            <h3 className="font-bold text-white text-base">{config.role}</h3>
          </div>

          <div className="border border-slate-800/80 p-4 rounded-2xl bg-slate-950/60">
            <p className="text-[10px] font-semibold text-slate-500 mb-1 uppercase tracking-wider">Location</p>
            <h3 className="font-semibold text-slate-200 text-sm">{config.location}</h3>
          </div>

          <div className="border border-slate-800/80 p-4 rounded-2xl bg-slate-950/60">
            <p className="text-[10px] font-semibold text-slate-500 mb-1 uppercase tracking-wider">Work Mode</p>
            <h3 className="font-semibold text-blue-300 text-sm">{config.workMode}</h3>
          </div>

          <div className="border border-slate-800/80 p-4 rounded-2xl bg-slate-950/60">
            <p className="text-[10px] font-semibold text-slate-500 mb-1 uppercase tracking-wider">Min Salary</p>
            <h3 className="font-semibold text-emerald-400 text-sm">{config.salaryCurrency === "INR" ? "₹" : "$"}{parseInt(config.salaryMin || "0").toLocaleString()} / {config.salaryPeriod}</h3>
          </div>

          <div className="col-span-1 md:col-span-2 pt-2 space-y-3">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="border border-slate-800/80 p-4 rounded-2xl bg-slate-950/60">
                <p className="text-[10px] font-semibold text-slate-500 mb-1 uppercase tracking-wider">AI LLM Model</p>
                <h3 className="font-bold text-cyan-300 text-sm">{config.llmModel || "openai/gpt-oss-120b"}</h3>
              </div>
              <div className="border border-slate-800/80 p-4 rounded-2xl bg-slate-950/60">
                <p className="text-[10px] font-semibold text-slate-500 mb-1 uppercase tracking-wider">Min Score Threshold</p>
                <h3 className="font-bold text-emerald-400 text-sm">{config.minScore || 80} / 100</h3>
              </div>
            </div>

            <div className="border border-slate-800/80 p-4 rounded-2xl bg-slate-950/60">
              <p className="text-[10px] font-semibold text-slate-500 mb-1 uppercase tracking-wider">Filtering & Match Instructions</p>
              <p className="text-xs text-slate-300 leading-relaxed italic">{config.customInstructions || "None provided"}</p>
            </div>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-400 mb-1">Target Role</label>
              <input
                type="text"
                value={editConfig.role}
                onChange={(e) => updateConfig("role", e.target.value)}
                className="w-full px-4 py-2.5 bg-slate-950 border border-slate-800 rounded-2xl text-slate-100 text-xs focus:ring-2 focus:ring-blue-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-400 mb-1">Location</label>
              <input
                type="text"
                value={editConfig.location}
                onChange={(e) => updateConfig("location", e.target.value)}
                className="w-full px-4 py-2.5 bg-slate-950 border border-slate-800 rounded-2xl text-slate-100 text-xs focus:ring-2 focus:ring-blue-500 focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-400 mb-1">Work Mode</label>
              <select
                value={editConfig.workMode}
                onChange={(e) => updateConfig("workMode", e.target.value)}
                className="w-full px-4 py-2.5 bg-slate-950 border border-slate-800 rounded-2xl text-slate-100 text-xs focus:ring-2 focus:ring-blue-500 focus:outline-none"
              >
                <option value="Remote">Remote</option>
                <option value="Hybrid">Hybrid</option>
                <option value="On-site">On-site</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-400 mb-1">Max Age (Days)</label>
              <input
                type="number"
                value={editConfig.fromage}
                onChange={(e) => updateConfig("fromage", e.target.value)}
                className="w-full px-4 py-2.5 bg-slate-950 border border-slate-800 rounded-2xl text-slate-100 text-xs focus:ring-2 focus:ring-blue-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-400 mb-1">Radius (Miles)</label>
              <input
                type="number"
                value={editConfig.radius}
                onChange={(e) => updateConfig("radius", e.target.value)}
                className="w-full px-4 py-2.5 bg-slate-950 border border-slate-800 rounded-2xl text-slate-100 text-xs focus:ring-2 focus:ring-blue-500 focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-400 mb-1">Min Salary</label>
              <div className="flex gap-2">
                <select
                  value={editConfig.salaryCurrency}
                  onChange={(e) => updateConfig("salaryCurrency", e.target.value)}
                  className="w-1/3 px-3 py-2.5 bg-slate-950 border border-slate-800 rounded-2xl text-slate-100 text-xs focus:ring-2 focus:ring-blue-500 focus:outline-none"
                >
                  <option value="USD">USD ($)</option>
                  <option value="INR">INR (₹)</option>
                </select>
                <input
                  type="number"
                  value={editConfig.salaryMin}
                  onChange={(e) => updateConfig("salaryMin", e.target.value)}
                  className="w-2/3 px-4 py-2.5 bg-slate-950 border border-slate-800 rounded-2xl text-slate-100 text-xs focus:ring-2 focus:ring-blue-500 focus:outline-none"
                />
              </div>
            </div>
          </div>

          <div className="pt-3 border-t border-slate-800 space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-400 mb-1">AI Model</label>
                <select
                  value={editConfig.llmModel || "openai/gpt-oss-120b"}
                  onChange={(e) => updateConfig("llmModel", e.target.value)}
                  className="w-full px-4 py-2.5 bg-slate-950 border border-slate-800 rounded-2xl text-slate-100 text-xs focus:ring-2 focus:ring-blue-500 focus:outline-none"
                >
                  <option value="openai/gpt-oss-120b">OpenAI GPT-OSS 120B (Groq ~500 tps - Recommended)</option>
                  <option value="openai/gpt-oss-20b">OpenAI GPT-OSS 20B (Groq ~1000 tps - Ultra Fast)</option>
                  <option value="qwen/qwen3.8-27b">Qwen 3.8 27B (Groq ~450 tps)</option>
                  <option value="llama-3.1-8b-instant">Llama 3.1 8B (Groq Legacy)</option>
                  <option value="llama3.2">Llama 3.2 (Local Ollama)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-400 mb-1">Min Score Threshold (0-100)</label>
                <input
                  type="number"
                  min="0" max="100"
                  value={editConfig.minScore || 80}
                  onChange={(e) => updateConfig("minScore", parseInt(e.target.value) || 0)}
                  className="w-full px-4 py-2.5 bg-slate-950 border border-slate-800 rounded-2xl text-slate-100 text-xs focus:ring-2 focus:ring-blue-500 focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-400 mb-1">Custom Evaluation Instructions</label>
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
