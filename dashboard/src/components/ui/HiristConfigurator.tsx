"use client";

import { useState, useEffect } from "react";
import { Settings2, Save, X, Globe, Sparkles, Sliders } from "lucide-react";
import toast from "react-hot-toast";
import { useGetHiristConfigQuery, useUpdateHiristConfigMutation, HiristConfigData } from "@/lib/store/api/configsApi";

export default function HiristConfigurator() {
  const { data: fetchedConfig, isLoading } = useGetHiristConfigQuery();
  const [updateHiristConfig, { isLoading: isSaving }] = useUpdateHiristConfigMutation();

  const [config, setConfig] = useState<HiristConfigData>({
    isEnabled: true,
    role: "Full Stack Developer",
    location: "Gurgaon/Gurugram",
    minexp: "2",
    maxexp: "3",
    posting: "3",
    workMode: "All",
    customUrl: "https://www.hirist.tech/c/full-stack-jobs?ref=homepagecat&minexp=2&maxexp=3&loc=Bangalore_Bhubaneshwar_Chandigarh_Gurgaon%2FGurugram&posting=3",
    salaryMin: "1200000",
    salaryCurrency: "INR",
    salaryPeriod: "Yearly",
    customInstructions: "Prioritize Next.js, MERN, React Native, and AI integrations (LLM, RAG). Ignore Angular/.NET.",
    minScore: 75,
    llmModel: "openai/gpt-oss-120b",
    resumeLink: ""
  });

  const [isEditing, setIsEditing] = useState(false);
  const [editConfig, setEditConfig] = useState<HiristConfigData>(config);

  useEffect(() => {
    if (fetchedConfig) {
      setConfig(fetchedConfig);
      setEditConfig(fetchedConfig);
    }
  }, [fetchedConfig]);

  const handleSave = async () => {
    try {
      await updateHiristConfig(editConfig).unwrap();
      setConfig(editConfig);
      setIsEditing(false);
      toast.success("Hirist configuration saved!");
    } catch (error: any) {
      toast.error(error?.data?.error || "Failed to save configuration.");
    }
  };

  const handleCancel = () => {
    setEditConfig(config);
    setIsEditing(false);
  };

  const updateConfig = (field: keyof HiristConfigData, value: any) => {
    setEditConfig(prev => ({ ...prev, [field]: value }));
  };

  if (isLoading) {
    return (
      <div className="p-6 bg-slate-900/80 rounded-3xl border border-slate-800 text-slate-400 text-xs font-mono animate-pulse">
        Loading Hirist Configuration...
      </div>
    );
  }

  return (
    <div className="bg-slate-900/80 border border-slate-800/80 rounded-3xl p-6 shadow-xl space-y-6">
      <div className="flex justify-between items-center border-b border-slate-800 pb-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-teal-500/10 border border-teal-500/20 text-teal-400 flex items-center justify-center">
            <Globe size={20} />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-lg font-bold text-white tracking-tight">Hirist.tech Search Config</h2>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-teal-500/10 text-teal-300 border border-teal-500/20">
                ACTIVE PROVIDER
              </span>
            </div>
            <p className="text-xs text-slate-400">Target high-density Indian tech roles with direct recruiter reach.</p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          {/* isEnabled toggle */}
          <div className="flex items-center gap-2 bg-slate-950 px-3 py-1.5 rounded-full border border-slate-800" title="Enable or disable Hirist scraper across the application">
            <span className="text-xs font-semibold text-slate-300">
              {config.isEnabled !== false ? "Enabled" : "Disabled"}
            </span>
            <button
              onClick={async () => {
                const nextVal = config.isEnabled === false ? true : false;
                setConfig(prev => ({ ...prev, isEnabled: nextVal }));
                setEditConfig(prev => ({ ...prev, isEnabled: nextVal }));
                try {
                  await updateHiristConfig({ ...config, isEnabled: nextVal }).unwrap();
                  toast.success(`Hirist scraper ${nextVal ? "enabled" : "disabled"}`);
                } catch {
                  toast.error("Failed to update status");
                }
              }}
              className={`w-9 h-5 rounded-full transition-colors relative flex items-center ${config.isEnabled !== false ? 'bg-teal-600' : 'bg-slate-700'}`}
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
                className="px-4 py-1.5 rounded-xl bg-teal-600 hover:bg-teal-500 text-white text-xs font-semibold flex items-center gap-1.5 shadow-lg shadow-teal-600/20 transition-all cursor-pointer"
              >
                <Save size={14} />
                {isSaving ? "Saving..." : "Save Config"}
              </button>
            </div>
          ) : (
            <button
              onClick={() => setIsEditing(true)}
              className="px-3 py-1.5 rounded-xl border border-slate-700 hover:bg-slate-800 text-slate-300 text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer"
            >
              <Settings2 size={14} />
              Edit Config
            </button>
          )}
        </div>
      </div>

      <div className="space-y-4">
        {/* Custom URL Field (Priority Override) */}
        <div className="space-y-1.5 bg-slate-950/60 p-4 rounded-2xl border border-slate-800/80">
          <div className="flex items-center justify-between">
            <label className="text-xs font-bold text-teal-300 flex items-center gap-1.5">
              <Globe size={13} />
              Hirist Direct Filter / Search URL (Overrides Individual Fields)
            </label>
            <span className="text-[10px] text-slate-500 font-mono">Recommended for 100% exact matches</span>
          </div>
          {isEditing ? (
            <input
              type="text"
              value={editConfig.customUrl || ""}
              onChange={(e) => updateConfig("customUrl", e.target.value)}
              placeholder="https://www.hirist.tech/c/full-stack-jobs?minexp=2&maxexp=3&loc=Bangalore_Bhubaneshwar_Chandigarh_Gurgaon%2FGurugram&posting=3"
              className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:ring-1 focus:ring-teal-500 font-mono"
            />
          ) : (
            <div className="text-xs font-mono text-slate-300 truncate bg-slate-900/80 px-3 py-2 rounded-xl border border-slate-800">
              {config.customUrl || <span className="text-slate-500 italic">None specified (using field filters below)</span>}
            </div>
          )}
          <p className="text-[11px] text-slate-400">
            Paste any filtered category or search link from Hirist.tech. The scraper automatically extracts all location IDs, experience bounds, and category filters directly.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          {/* Target Role */}
          <div className="space-y-1">
            <label className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">Target Role / Category</label>
            {isEditing ? (
              <input
                type="text"
                value={editConfig.role || ""}
                onChange={(e) => updateConfig("role", e.target.value)}
                placeholder="Full Stack Developer"
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:ring-1 focus:ring-teal-500"
              />
            ) : (
              <div className="text-xs font-semibold text-white bg-slate-950 px-3 py-2 rounded-xl border border-slate-800/80">
                {config.role || "Full Stack Developer"}
              </div>
            )}
          </div>

          {/* Location */}
          <div className="space-y-1">
            <label className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">Target Locations</label>
            {isEditing ? (
              <input
                type="text"
                value={editConfig.location || ""}
                onChange={(e) => updateConfig("location", e.target.value)}
                placeholder="Gurgaon, Noida, Bangalore"
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:ring-1 focus:ring-teal-500"
              />
            ) : (
              <div className="text-xs font-semibold text-white bg-slate-950 px-3 py-2 rounded-xl border border-slate-800/80">
                {config.location || "Gurgaon/Gurugram"}
              </div>
            )}
          </div>

          {/* Min / Max Exp */}
          <div className="space-y-1">
            <label className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">Experience (Min - Max Yrs)</label>
            {isEditing ? (
              <div className="flex gap-2">
                <input
                  type="number"
                  value={editConfig.minexp || "2"}
                  onChange={(e) => updateConfig("minexp", e.target.value)}
                  placeholder="Min"
                  className="w-1/2 bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:ring-1 focus:ring-teal-500"
                />
                <input
                  type="number"
                  value={editConfig.maxexp || "3"}
                  onChange={(e) => updateConfig("maxexp", e.target.value)}
                  placeholder="Max"
                  className="w-1/2 bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:ring-1 focus:ring-teal-500"
                />
              </div>
            ) : (
              <div className="text-xs font-semibold text-white bg-slate-950 px-3 py-2 rounded-xl border border-slate-800/80">
                {config.minexp || "2"} – {config.maxexp || "3"} Years
              </div>
            )}
          </div>

          {/* Posting Age */}
          <div className="space-y-1">
            <label className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">Posted Within</label>
            {isEditing ? (
              <select
                value={editConfig.posting || "3"}
                onChange={(e) => updateConfig("posting", e.target.value)}
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:ring-1 focus:ring-teal-500"
              >
                <option value="1">Past 24 Hours</option>
                <option value="3">Past 3 Days</option>
                <option value="7">Past 7 Days</option>
                <option value="15">Past 15 Days</option>
                <option value="30">Past 30 Days</option>
              </select>
            ) : (
              <div className="text-xs font-semibold text-white bg-slate-950 px-3 py-2 rounded-xl border border-slate-800/80">
                {config.posting === "1" ? "Past 24 Hours" : `Past ${config.posting || "3"} Days`}
              </div>
            )}
          </div>
        </div>

        {/* Second Row: Salary & Threshold */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="space-y-1">
            <label className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">Min Salary Filter</label>
            {isEditing ? (
              <div className="flex gap-2">
                <input
                  type="text"
                  value={editConfig.salaryMin || ""}
                  onChange={(e) => updateConfig("salaryMin", e.target.value)}
                  placeholder="1200000"
                  className="w-2/3 bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:ring-1 focus:ring-teal-500"
                />
                <select
                  value={editConfig.salaryPeriod || "Yearly"}
                  onChange={(e) => updateConfig("salaryPeriod", e.target.value)}
                  className="w-1/3 bg-slate-950 border border-slate-800 rounded-xl px-2 py-2 text-xs text-white focus:outline-none focus:ring-1 focus:ring-teal-500"
                >
                  <option value="Yearly">LPA (Yearly)</option>
                  <option value="Monthly">Monthly</option>
                </select>
              </div>
            ) : (
              <div className="text-xs font-semibold text-white bg-slate-950 px-3 py-2 rounded-xl border border-slate-800/80">
                ₹{config.salaryMin || "12,00,000"} {config.salaryPeriod || "Yearly"}
              </div>
            )}
          </div>

          <div className="space-y-1">
            <label className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">Min Match Score</label>
            {isEditing ? (
              <input
                type="number"
                min={50}
                max={100}
                value={editConfig.minScore ?? 75}
                onChange={(e) => updateConfig("minScore", Number(e.target.value))}
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:ring-1 focus:ring-teal-500"
              />
            ) : (
              <div className="text-xs font-semibold text-teal-400 font-mono bg-slate-950 px-3 py-2 rounded-xl border border-slate-800/80">
                {config.minScore ?? 75}% Threshold
              </div>
            )}
          </div>

          <div className="space-y-1">
            <label className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">LLM Evaluation Model</label>
            {isEditing ? (
              <select
                value={editConfig.llmModel || "openai/gpt-oss-120b"}
                onChange={(e) => updateConfig("llmModel", e.target.value)}
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:ring-1 focus:ring-teal-500"
              >
                <option value="openai/gpt-oss-120b">OpenAI GPT-OSS 120B (Groq ~500 tps - Recommended)</option>
                <option value="openai/gpt-oss-20b">OpenAI GPT-OSS 20B (Groq ~1000 tps - Ultra Fast)</option>
                <option value="qwen/qwen3.8-27b">Qwen 3.8 27B (Groq ~450 tps)</option>
                <option value="llama-3.1-8b-instant">Llama 3.1 8B (Groq Legacy)</option>
                <option value="llama3.2">Llama 3.2 (Local Ollama)</option>
              </select>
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
              onChange={(e) => updateConfig("customInstructions", e.target.value)}
              placeholder="e.g. Prioritize Next.js, MERN, React Native, and AI integrations (LLM, RAG). Ignore Angular/.NET."
              className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:ring-1 focus:ring-teal-500"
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
