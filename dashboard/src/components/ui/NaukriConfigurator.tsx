"use client";

import { useState, useEffect } from "react";
import { Settings2, Save, X, Globe, Sparkles, Sliders, Briefcase, MapPin, Calendar, DollarSign, Bot, Layers } from "lucide-react";
import toast from "react-hot-toast";
import { useGetNaukriConfigQuery, useUpdateNaukriConfigMutation, NaukriConfigData } from "@/lib/store/api/configsApi";

export default function NaukriConfigurator() {
  const { data: fetchedConfig, isLoading } = useGetNaukriConfigQuery();
  const [updateNaukriConfig, { isLoading: isSaving }] = useUpdateNaukriConfigMutation();

  const [config, setConfig] = useState<NaukriConfigData>({
    isEnabled: true,
    role: "Full Stack Developer, Full Stack Development, Java Full Stack",
    location: "Mohali, Noida, Gurgaon, Delhi NCR",
    experience: "3",
    jobAge: "3",
    workMode: "All",
    customUrl: "https://www.naukri.com/fullstack-developer-fullstack-development-java-fullstack-jobs-in-mohali?k=fullstack%20developer%2C%20fullstack%20development%2C%20java%20fullstack&l=mohali%2C%20noida&nignbevent_src=jobsearchDeskGNB&experience=3",
    salaryMin: "1000000",
    salaryCurrency: "INR",
    salaryPeriod: "Yearly",
    customInstructions: "Prioritize Full Stack roles with React, Next.js, Node.js or Java Fullstack. Check AI integrations (LLM, RAG).",
    minScore: 75,
    llmModel: "openai/gpt-oss-120b"
  });

  const [isEditing, setIsEditing] = useState(false);
  const [editConfig, setEditConfig] = useState<NaukriConfigData>(config);

  useEffect(() => {
    if (fetchedConfig) {
      setConfig(fetchedConfig);
      setEditConfig(fetchedConfig);
    }
  }, [fetchedConfig]);

  const handleSave = async () => {
    try {
      await updateNaukriConfig(editConfig).unwrap();
      setConfig(editConfig);
      setIsEditing(false);
      toast.success("Naukri.com configuration saved!");
    } catch (error: any) {
      toast.error(error?.data?.error || "Failed to save configuration.");
    }
  };

  const handleCancel = () => {
    setEditConfig(config);
    setIsEditing(false);
  };

  const updateConfig = (field: keyof NaukriConfigData, value: any) => {
    setEditConfig(prev => ({ ...prev, [field]: value }));
  };

  if (isLoading) {
    return (
      <div className="p-6 bg-slate-900/80 rounded-3xl border border-slate-800 text-slate-400 text-xs font-mono animate-pulse">
        Loading Naukri Configuration...
      </div>
    );
  }

  return (
    <div className="bg-slate-900/80 border border-slate-800/80 rounded-3xl p-6 shadow-xl space-y-6">
      <div className="flex justify-between items-center border-b border-slate-800 pb-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-amber-500/10 border border-amber-500/20 text-amber-400 flex items-center justify-center">
            <Globe size={20} />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-lg font-bold text-white tracking-tight">Naukri.com Search Config</h2>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-amber-500/10 text-amber-300 border border-amber-500/20">
                MULTI-LOCATION IN ONE QUERY
              </span>
            </div>
            <p className="text-xs text-slate-400">Target multi-city Indian tech roles with single-query efficiency and rich salary/experience filters.</p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          {/* isEnabled toggle */}
          <div className="flex items-center gap-2 bg-slate-950 px-3 py-1.5 rounded-full border border-slate-800" title="Enable or disable Naukri scraper across the application">
            <span className="text-xs font-semibold text-slate-300">
              {config.isEnabled !== false ? "Enabled" : "Disabled"}
            </span>
            <button
              onClick={async () => {
                const nextVal = config.isEnabled === false ? true : false;
                setConfig(prev => ({ ...prev, isEnabled: nextVal }));
                setEditConfig(prev => ({ ...prev, isEnabled: nextVal }));
                try {
                  await updateNaukriConfig({ ...config, isEnabled: nextVal }).unwrap();
                  toast.success(`Naukri scraper ${nextVal ? "enabled" : "disabled"}`);
                } catch {
                  toast.error("Failed to update status");
                }
              }}
              className={`w-9 h-5 rounded-full transition-colors relative flex items-center ${config.isEnabled !== false ? 'bg-amber-600' : 'bg-slate-700'}`}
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
                className="px-4 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-semibold flex items-center gap-1.5 shadow-lg shadow-amber-600/20 transition-all cursor-pointer"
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
            <label className="text-xs font-bold text-amber-300 flex items-center gap-1.5">
              <Globe size={13} />
              Naukri Direct Search URL (Overrides Individual Fields)
            </label>
            <span className="text-[10px] text-slate-500 font-mono">Recommended for 100% exact matches</span>
          </div>
          {isEditing ? (
            <input
              type="text"
              value={editConfig.customUrl || ""}
              onChange={(e) => updateConfig("customUrl", e.target.value)}
              placeholder="https://www.naukri.com/fullstack-developer-fullstack-development-java-fullstack-jobs-in-mohali?k=fullstack%20developer%2C%20fullstack%20development%2C%20java%20fullstack&l=mohali%2C%20noida&nignbevent_src=jobsearchDeskGNB&experience=3"
              className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:ring-1 focus:ring-amber-500 font-mono"
            />
          ) : (
            <div className="text-xs font-mono text-slate-300 truncate bg-slate-900/80 px-3 py-2 rounded-xl border border-slate-800">
              {config.customUrl || <span className="text-slate-500 italic">None specified (using field filters below)</span>}
            </div>
          )}
          <p className="text-[11px] text-slate-400">
            Paste any filtered search URL directly from Naukri.com. The scraper will scrape directly from this page, including pagination.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          {/* Target Role / Keywords */}
          <div className="space-y-1">
            <label className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider flex items-center gap-1">
              <Briefcase size={12} className="text-slate-500" />
              Keywords / Roles
            </label>
            {isEditing ? (
              <input
                type="text"
                value={editConfig.role || ""}
                onChange={(e) => updateConfig("role", e.target.value)}
                placeholder="Full Stack Developer, Java Full Stack"
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:ring-1 focus:ring-amber-500"
              />
            ) : (
              <div className="text-xs font-semibold text-white bg-slate-950 px-3 py-2 rounded-xl border border-slate-800/80 truncate" title={config.role}>
                {config.role || "Full Stack Developer"}
              </div>
            )}
            <span className="text-[10px] text-slate-500">Comma-separated</span>
          </div>

          {/* Location */}
          <div className="space-y-1">
            <label className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider flex items-center gap-1">
              <MapPin size={12} className="text-slate-500" />
              Locations (Multi)
            </label>
            {isEditing ? (
              <input
                type="text"
                value={editConfig.location || ""}
                onChange={(e) => updateConfig("location", e.target.value)}
                placeholder="Mohali, Noida, Gurgaon"
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:ring-1 focus:ring-amber-500"
              />
            ) : (
              <div className="text-xs font-semibold text-white bg-slate-950 px-3 py-2 rounded-xl border border-slate-800/80 truncate" title={config.location}>
                {config.location || "Mohali, Noida"}
              </div>
            )}
            <span className="text-[10px] text-slate-500">All scraped in 1 query</span>
          </div>

          {/* Experience */}
          <div className="space-y-1">
            <label className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider flex items-center gap-1">
              <Calendar size={12} className="text-slate-500" />
              Experience (Years)
            </label>
            {isEditing ? (
              <input
                type="number"
                min="0"
                max="30"
                value={editConfig.experience || "3"}
                onChange={(e) => updateConfig("experience", e.target.value)}
                placeholder="3"
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:ring-1 focus:ring-amber-500"
              />
            ) : (
              <div className="text-xs font-semibold text-white bg-slate-950 px-3 py-2 rounded-xl border border-slate-800/80">
                {config.experience || "3"} Years
              </div>
            )}
            <span className="text-[10px] text-slate-500">Target experience</span>
          </div>

          {/* Posting Age */}
          <div className="space-y-1">
            <label className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">Freshness / Posted</label>
            {isEditing ? (
              <select
                value={editConfig.jobAge || "3"}
                onChange={(e) => updateConfig("jobAge", e.target.value)}
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:ring-1 focus:ring-amber-500"
              >
                <option value="1">Past 24 Hours</option>
                <option value="3">Past 3 Days</option>
                <option value="7">Past 7 Days</option>
                <option value="15">Past 15 Days</option>
                <option value="30">Past 30 Days</option>
                <option value="all">Any Time</option>
              </select>
            ) : (
              <div className="text-xs font-semibold text-white bg-slate-950 px-3 py-2 rounded-xl border border-slate-800/80">
                {config.jobAge === "1" ? "Past 24 Hours" : config.jobAge === "3" ? "Past 3 Days" : config.jobAge === "7" ? "Past 7 Days" : config.jobAge === "15" ? "Past 15 Days" : config.jobAge === "30" ? "Past 30 Days" : "Any Time"}
              </div>
            )}
            <span className="text-[10px] text-slate-500">Date filter</span>
          </div>
        </div>

        {/* Salary & Work Mode Settings */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2">
          {/* Work Mode */}
          <div className="space-y-1">
            <label className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">Work Mode</label>
            {isEditing ? (
              <select
                value={editConfig.workMode || "All"}
                onChange={(e) => updateConfig("workMode", e.target.value)}
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:ring-1 focus:ring-amber-500"
              >
                <option value="All">All Modes (Remote, Hybrid, On-site)</option>
                <option value="Remote">Remote / Work from Home</option>
                <option value="Hybrid">Hybrid</option>
                <option value="On-site">On-site</option>
              </select>
            ) : (
              <div className="text-xs font-semibold text-white bg-slate-950 px-3 py-2 rounded-xl border border-slate-800/80">
                {config.workMode || "All"}
              </div>
            )}
          </div>

          {/* Min Salary */}
          <div className="space-y-1">
            <label className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider flex items-center gap-1">
              <DollarSign size={12} className="text-slate-500" />
              Minimum Target Salary
            </label>
            {isEditing ? (
              <div className="flex gap-2">
                <input
                  type="text"
                  value={editConfig.salaryMin || ""}
                  onChange={(e) => updateConfig("salaryMin", e.target.value)}
                  placeholder="1000000"
                  className="w-2/3 bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:ring-1 focus:ring-amber-500"
                />
                <select
                  value={editConfig.salaryPeriod || "Yearly"}
                  onChange={(e) => updateConfig("salaryPeriod", e.target.value)}
                  className="w-1/3 bg-slate-950 border border-slate-800 rounded-xl px-2 py-2 text-xs text-white focus:outline-none focus:ring-1 focus:ring-amber-500"
                >
                  <option value="Yearly">PA (LPA)</option>
                  <option value="Monthly">Monthly</option>
                </select>
              </div>
            ) : (
              <div className="text-xs font-semibold text-emerald-400 bg-slate-950 px-3 py-2 rounded-xl border border-slate-800/80">
                ₹{Number(config.salaryMin || 1000000).toLocaleString('en-IN')} / {config.salaryPeriod || "Yearly"}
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
              <select
                value={editConfig.llmModel || "openai/gpt-oss-120b"}
                onChange={(e) => updateConfig("llmModel", e.target.value)}
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:ring-1 focus:ring-amber-500"
              >
                <option value="openai/gpt-oss-120b">OpenAI GPT-OSS 120B (Groq ~500 tps - Recommended)</option>
                <option value="openai/gpt-oss-20b">OpenAI GPT-OSS 20B (Groq ~1000 tps - Ultra Fast)</option>
                <option value="qwen/qwen3.8-27b">Qwen 3.8 27B (Groq ~450 tps)</option>
                <option value="llama-3.1-8b-instant">Llama 3.1 8B (Groq Legacy)</option>
                <option value="llama-3.3-70b-versatile">Llama 3.3 70B (Groq Legacy)</option>
                <option value="llama3.2">Llama 3.2 (Local Ollama)</option>
              </select>
            ) : (
              <div className="text-xs font-semibold text-indigo-300 bg-slate-950 px-3 py-2 rounded-xl border border-slate-800/80 font-mono">
                {config.llmModel || "openai/gpt-oss-120b"}
              </div>
            )}
          </div>
        </div>

        {/* AI Custom Filtering Instructions & Min Score */}
        <div className="space-y-2 pt-2 border-t border-slate-800/60">
          <div className="flex items-center justify-between">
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
                  className="w-16 bg-slate-950 border border-slate-800 rounded-lg px-2 py-1 text-xs text-white text-center focus:outline-none focus:ring-1 focus:ring-amber-500"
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
              placeholder="e.g. Prioritize Full Stack roles with React, Next.js, Node.js or Java Fullstack. Require at least 2+ years experience. Ignore pure backend C++ or legacy PHP."
              className="w-full bg-slate-950 border border-slate-800 rounded-xl p-3 text-xs text-white placeholder-slate-500 focus:outline-none focus:ring-1 focus:ring-amber-500 leading-relaxed font-sans"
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
