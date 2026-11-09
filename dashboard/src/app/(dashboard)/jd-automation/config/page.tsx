"use client";

import React, { useState, useEffect } from "react";
import {
  Sliders,
  Sparkles,
  Save,
  RotateCcw,
  ShieldCheck,
  Plus,
  Trash2,
  CheckCircle2,
  AlertCircle,
  HelpCircle,
  Lock,
  ChevronDown,
} from "lucide-react";
import toast from "react-hot-toast";
import {
  useGetJdOutreachConfigQuery,
  useUpdateJdOutreachConfigMutation,
} from "@/lib/store/api/jdAutomationApi";
import {
  DEFAULT_JD_OUTREACH_CONFIG,
  DEFAULT_BANNED_PHRASES,
  IJdOutreachConfig,
  OutreachArchetype,
  OpenerPreference,
} from "@/types/jdOutreachConfig";

const ARCHETYPE_DESCRIPTIONS: Record<
  OutreachArchetype,
  { name: string; tag: string; description: string; example: string }
> = {
  question_led: {
    name: "Question-Led",
    tag: "High Engagement",
    description: "Opens with a targeted question about a specific problem the team or role is solving.",
    example: '"How are you handling the need for fast, reliable backend services that feed real-time insights?"',
  },
  direct: {
    name: "Direct & Concise",
    tag: "60-80 Words",
    description: "Two plain sentences on why your background directly fits their requirements, followed by one small ask.",
    example: '"The Frontend role aligns closely with my experience scaling Next.js apps. Would you be open to a brief call?"',
  },
  results_first: {
    name: "Results-First",
    tag: "Metric Heavy",
    description: "Leads immediately with a concrete metric or result achieved, connecting it to the open role.",
    example: '"I reduced checkout latency by 60% and scaled our system to 120k daily users—experience that matches your team\'s goals."',
  },
  story_led: {
    name: "Story-Led",
    tag: "Narrative Arc",
    description: "Briefly frames an achievement as a two-sentence mini story before connecting it to the position.",
    example: '"When our team had 4 weeks to rebuild core pipelines, I architected an asynchronous queue system that hit our MVP deadline."',
  },
};

const OPENER_OPTIONS: { id: OpenerPreference; label: string; desc: string }[] = [
  { id: "auto", label: "Auto / Random", desc: "Allows the engine to dynamically vary openers to prevent robotic patterns" },
  { id: "question", label: "Problem Question", desc: "Opens with a provocative, relevant question about the company's domain" },
  { id: "achievement", label: "Direct Achievement", desc: "Leads with your strongest quantitative resume accomplishment" },
  { id: "requirement", label: "JD Requirement", desc: "States the job's core technical requirement and matches your exact experience" },
  { id: "intent", label: "Role Interest", desc: "States plainly which role you applied for or are interested in" },
  { id: "company_work", label: "Company Product Hook", desc: "References something specific from the job description or company research" },
];

const AVAILABLE_MODELS = [
  { id: "openai/gpt-oss-120b", name: "GPT-OSS 120B (Recommended)", badge: "Highest Precision" },
  { id: "llama-3.3-70b-versatile", name: "Llama 3.3 70B Versatile", badge: "Fast & Sharp" },
  { id: "mixtral-8x7b-32768", name: "Mixtral 8x7B (32k context)", badge: "Long Context" },
  { id: "llama-3.1-8b-instant", name: "Llama 3.1 8B Instant", badge: "Sub-second" },
];

export default function JdAutomationConfigPage() {
  const { data: serverConfig, isLoading, isError } = useGetJdOutreachConfigQuery();
  const [updateConfig, { isLoading: isSaving }] = useUpdateJdOutreachConfigMutation();

  const [form, setForm] = useState<IJdOutreachConfig>(DEFAULT_JD_OUTREACH_CONFIG);
  const [newBannedPhrase, setNewBannedPhrase] = useState("");
  const [newLink, setNewLink] = useState({ label: "", url: "" });
  const [hasChanges, setHasChanges] = useState(false);

  useEffect(() => {
    if (serverConfig) {
      setForm(serverConfig);
      setHasChanges(false);
    }
  }, [serverConfig]);

  const handleChange = (updater: (prev: IJdOutreachConfig) => IJdOutreachConfig) => {
    setForm((prev) => {
      const next = updater(prev);
      setHasChanges(true);
      return next;
    });
  };

  const toggleArchetype = (arch: OutreachArchetype) => {
    handleChange((prev) => {
      const current = prev.archetypes?.enabled || [];
      const exists = current.includes(arch);
      let nextList = exists ? current.filter((a) => a !== arch) : [...current, arch];
      if (nextList.length === 0) {
        toast.error("You must have at least one archetype enabled.");
        return prev;
      }
      return {
        ...prev,
        archetypes: {
          ...prev.archetypes,
          enabled: nextList,
          preference: !nextList.includes(prev.archetypes.preference as any) ? "random" : prev.archetypes.preference,
        },
      };
    });
  };

  const handleAddBannedPhrase = () => {
    const trimmed = newBannedPhrase.trim().toLowerCase();
    if (!trimmed) return;
    if (form.bannedPhrases.map((p) => p.toLowerCase()).includes(trimmed)) {
      toast.error("Phrase is already in your banned list.");
      return;
    }
    handleChange((prev) => ({
      ...prev,
      bannedPhrases: [...prev.bannedPhrases, trimmed],
    }));
    setNewBannedPhrase("");
  };

  const handleRemoveBannedPhrase = (phrase: string) => {
    handleChange((prev) => ({
      ...prev,
      bannedPhrases: prev.bannedPhrases.filter((p) => p !== phrase),
    }));
  };

  const handleResetBannedPhrases = () => {
    if (confirm("Reset banned phrases to default recommendations?")) {
      handleChange((prev) => ({
        ...prev,
        bannedPhrases: DEFAULT_BANNED_PHRASES,
      }));
      toast.success("Banned phrases reset to defaults.");
    }
  };

  const handleAddCustomLink = () => {
    if (!newLink.label.trim() || !newLink.url.trim()) {
      toast.error("Please provide both a label and a valid URL.");
      return;
    }
    handleChange((prev) => ({
      ...prev,
      signature: {
        ...prev.signature,
        customLinks: [...(prev.signature.customLinks || []), { ...newLink }],
      },
    }));
    setNewLink({ label: "", url: "" });
  };

  const handleRemoveCustomLink = (index: number) => {
    handleChange((prev) => ({
      ...prev,
      signature: {
        ...prev.signature,
        customLinks: prev.signature.customLinks.filter((_, i) => i !== index),
      },
    }));
  };

  const handleSave = async () => {
    try {
      await updateConfig(form).unwrap();
      setHasChanges(false);
      toast.success("Outreach preferences saved successfully!");
    } catch (err: any) {
      toast.error(err?.data?.error || "Failed to save configuration.");
    }
  };

  const handleResetAll = () => {
    if (confirm("Restore all outreach settings to factory defaults? Any customizations will be lost.")) {
      setForm({ ...DEFAULT_JD_OUTREACH_CONFIG });
      setHasChanges(true);
      toast.success("Defaults loaded. Click Save Changes to commit.");
    }
  };

  if (isLoading) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[400px] text-slate-400 gap-3">
        <div className="w-8 h-8 border-2 border-amber-500 border-t-transparent rounded-full animate-spin" />
        <p className="text-sm font-medium">Loading user outreach configuration...</p>
      </div>
    );
  }

  if (isError) {
    return (
      <div className="p-6 bg-red-950/40 border border-red-800/60 rounded-2xl text-red-200 flex items-center gap-4">
        <AlertCircle className="w-6 h-6 text-red-400 shrink-0" />
        <div>
          <p className="font-semibold">Failed to load configuration</p>
          <p className="text-xs text-red-300/80 mt-0.5">Please check your network connection or verify session auth.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-8 pb-16">
      {/* RLS Security Banner */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between p-4 bg-slate-900/60 border border-slate-800 rounded-2xl gap-3">
        <div className="flex items-center gap-3">
          <div className="p-2 bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 rounded-xl">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold uppercase tracking-wider text-emerald-400">Application-Level RLS Active</span>
              <span className="text-[10px] bg-slate-800 text-slate-400 px-2 py-0.5 rounded-full border border-slate-700">user_id scoped</span>
            </div>
            <p className="text-xs text-slate-400 mt-0.5">
              These outreach parameters are isolated to your account in MongoDB and govern all email, WhatsApp, and InMail drafts.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            onClick={handleResetAll}
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs text-slate-400 hover:text-slate-200 bg-slate-800/80 hover:bg-slate-800 border border-slate-700 rounded-xl transition"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset Defaults</span>
          </button>
          <button
            onClick={handleSave}
            disabled={isSaving || !hasChanges}
            className={`flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold rounded-xl transition shadow-lg ${
              hasChanges
                ? "bg-amber-500 hover:bg-amber-400 text-slate-950 shadow-amber-500/20"
                : "bg-slate-800 text-slate-500 border border-slate-700 cursor-not-allowed"
            }`}
          >
            <Save className="w-3.5 h-3.5" />
            <span>{isSaving ? "Saving..." : hasChanges ? "Save Changes" : "Saved"}</span>
          </button>
        </div>
      </div>

      {/* Grid: Main Sections */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 items-start">
        
        {/* SECTION 1: ARCHETYPES & STRATEGY */}
        <div className="p-6 bg-slate-900/60 border border-slate-800/80 rounded-3xl space-y-5">
          <div className="flex items-center justify-between border-b border-slate-800 pb-4">
            <div>
              <h3 className="text-sm font-bold text-slate-100 flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-amber-400" />
                Writing Archetypes
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">Toggle allowed AI message frameworks and define default preference.</p>
            </div>
          </div>

          <div className="space-y-3">
            {(Object.keys(ARCHETYPE_DESCRIPTIONS) as OutreachArchetype[]).map((archKey) => {
              const meta = ARCHETYPE_DESCRIPTIONS[archKey];
              const isEnabled = form.archetypes?.enabled?.includes(archKey) ?? true;
              return (
                <div
                  key={archKey}
                  onClick={() => toggleArchetype(archKey)}
                  className={`p-3.5 rounded-2xl border transition cursor-pointer select-none ${
                    isEnabled
                      ? "bg-slate-800/50 border-amber-500/40 text-slate-200 shadow-sm"
                      : "bg-slate-950/40 border-slate-800/60 text-slate-500 opacity-60"
                  }`}
                >
                  <div className="flex items-center justify-between mb-1">
                    <div className="flex items-center gap-2">
                      <div
                        className={`w-4 h-4 rounded-md border flex items-center justify-center ${
                          isEnabled
                            ? "bg-amber-500 border-amber-400 text-slate-950"
                            : "border-slate-700 bg-slate-900"
                        }`}
                      >
                        {isEnabled && <CheckCircle2 className="w-3.5 h-3.5 stroke-[3]" />}
                      </div>
                      <span className="text-xs font-bold text-slate-200">{meta.name}</span>
                    </div>
                    <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-slate-900 border border-slate-700 text-amber-400/90">
                      {meta.tag}
                    </span>
                  </div>
                  <p className="text-xs text-slate-400 pl-6">{meta.description}</p>
                  <p className="text-[11px] text-slate-500 pl-6 mt-1 italic font-mono">{meta.example}</p>
                </div>
              );
            })}
          </div>

          {/* Archetype Preference */}
          <div className="pt-2 border-t border-slate-800/60 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <label className="text-xs font-semibold text-slate-300">Default Archetype Strategy</label>
              <p className="text-[11px] text-slate-500">Pick a forced archetype or rotate dynamically.</p>
            </div>
            <select
              value={form.archetypes?.preference || "random"}
              onChange={(e) =>
                handleChange((prev) => ({
                  ...prev,
                  archetypes: { ...prev.archetypes, preference: e.target.value as any },
                }))
              }
              className="bg-slate-950 border border-slate-700 text-slate-200 text-xs rounded-xl px-3 py-2 focus:outline-none focus:border-amber-400"
            >
              <option value="random">Dynamic Rotation (Random)</option>
              {form.archetypes?.enabled?.map((a) => (
                <option key={a} value={a}>
                  Always use {ARCHETYPE_DESCRIPTIONS[a]?.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* SECTION 2: OPENER STYLE & INFERENCE MODEL */}
        <div className="space-y-8">
          
          {/* Opener Style */}
          <div className="p-6 bg-slate-900/60 border border-slate-800/80 rounded-3xl space-y-4">
            <div className="border-b border-slate-800 pb-3">
              <h3 className="text-sm font-bold text-slate-100 flex items-center gap-2">
                <Sliders className="w-4 h-4 text-amber-400" />
                Opener Hook Style
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">Controls how the first sentence introduces your value proposition.</p>
            </div>

            <div className="space-y-2">
              {OPENER_OPTIONS.map((opt) => {
                const selected = (form.opener?.preference || "auto") === opt.id;
                return (
                  <label
                    key={opt.id}
                    onClick={() =>
                      handleChange((prev) => ({
                        ...prev,
                        opener: { preference: opt.id },
                      }))
                    }
                    className={`flex items-start gap-3 p-3 rounded-2xl border transition cursor-pointer ${
                      selected
                        ? "bg-slate-800/60 border-amber-500/50 text-slate-200"
                        : "bg-slate-950/30 border-slate-800/60 text-slate-400 hover:bg-slate-800/30"
                    }`}
                  >
                    <input
                      type="radio"
                      name="openerPreference"
                      checked={selected}
                      onChange={() => {}}
                      className="mt-0.5 text-amber-500 focus:ring-0 cursor-pointer"
                    />
                    <div>
                      <div className="text-xs font-bold text-slate-200">{opt.label}</div>
                      <div className="text-[11px] text-slate-400 mt-0.5">{opt.desc}</div>
                    </div>
                  </label>
                );
              })}
            </div>
          </div>

          {/* AI Model & Generation Engine */}
          <div className="p-6 bg-slate-900/60 border border-slate-800/80 rounded-3xl space-y-4">
            <div className="border-b border-slate-800 pb-3">
              <h3 className="text-sm font-bold text-slate-100 flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-amber-400" />
                LLM Inference & Generation Engine
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">Model parameters driving outreach generation via Groq.</p>
            </div>

            <div className="space-y-4">
              <div>
                <label className="text-xs font-semibold text-slate-300 block mb-1.5">Writer Model</label>
                <select
                  value={form.aiModel?.model || "openai/gpt-oss-120b"}
                  onChange={(e) =>
                    handleChange((prev) => ({
                      ...prev,
                      aiModel: { ...prev.aiModel, model: e.target.value },
                    }))
                  }
                  className="w-full bg-slate-950 border border-slate-700 text-slate-200 text-xs rounded-xl px-3 py-2.5 focus:outline-none focus:border-amber-400"
                >
                  {AVAILABLE_MODELS.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name} — [{m.badge}]
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <div className="flex justify-between items-center mb-1">
                  <label className="text-xs font-semibold text-slate-300">Creativity / Temperature</label>
                  <span className="text-xs font-mono text-amber-400 font-bold">{form.aiModel?.temperature ?? 0.8}</span>
                </div>
                <input
                  type="range"
                  min="0.2"
                  max="1.0"
                  step="0.05"
                  value={form.aiModel?.temperature ?? 0.8}
                  onChange={(e) =>
                    handleChange((prev) => ({
                      ...prev,
                      aiModel: { ...prev.aiModel, temperature: parseFloat(e.target.value) },
                    }))
                  }
                  className="w-full accent-amber-500 cursor-pointer"
                />
                <div className="flex justify-between text-[10px] text-slate-500 font-mono mt-1">
                  <span>0.2 (Strict / Precise)</span>
                  <span>0.8 (Balanced Default)</span>
                  <span>1.0 (Highly Creative)</span>
                </div>
              </div>

              <div className="pt-2 border-t border-slate-800/60 flex items-center justify-between">
                <div>
                  <span className="text-xs font-semibold text-slate-300 block">Default JD Automation Mode</span>
                  <span className="text-[11px] text-slate-500">Choose between immediate heuristic parsing or deep AI outreach generation.</span>
                </div>
                <select
                  value={form.aiModel?.defaultMode || "full"}
                  onChange={(e) =>
                    handleChange((prev) => ({
                      ...prev,
                      aiModel: { ...prev.aiModel, defaultMode: e.target.value as any },
                    }))
                  }
                  className="bg-slate-950 border border-slate-700 text-slate-200 text-xs rounded-xl px-3 py-2 focus:outline-none focus:border-amber-400"
                >
                  <option value="full">Full AI Draft Generation</option>
                  <option value="fast">Fast Heuristic Only</option>
                </select>
              </div>
            </div>
          </div>

        </div>

      </div>

      {/* SECTION 3: WORD LIMITS & CONSTRAINTS */}
      <div className="p-6 bg-slate-900/60 border border-slate-800/80 rounded-3xl space-y-5">
        <div className="flex items-center justify-between border-b border-slate-800 pb-3">
          <div>
            <h3 className="text-sm font-bold text-slate-100 flex items-center gap-2">
              <Sliders className="w-4 h-4 text-amber-400" />
              Word Count & Channel Constraints
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              The deterministic checker rejects drafts outside these limits and triggers an automatic repair pass.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {/* Email */}
          <div className="p-4 bg-slate-950/40 border border-slate-800/70 rounded-2xl space-y-3">
            <span className="text-xs font-bold text-slate-200 block">Cold Email</span>
            <div className="flex items-center gap-3">
              <div className="flex-1">
                <label className="text-[10px] text-slate-400 block mb-1">Min Words</label>
                <input
                  type="number"
                  min="30"
                  max="120"
                  value={form.limits?.email?.minWords ?? 70}
                  onChange={(e) =>
                    handleChange((prev) => ({
                      ...prev,
                      limits: {
                        ...prev.limits,
                        email: { ...prev.limits.email, minWords: parseInt(e.target.value) || 30 },
                      },
                    }))
                  }
                  className="w-full bg-slate-900 border border-slate-700 rounded-xl px-2.5 py-1.5 text-xs text-slate-200 font-mono"
                />
              </div>
              <div className="flex-1">
                <label className="text-[10px] text-slate-400 block mb-1">Max Words</label>
                <input
                  type="number"
                  min="80"
                  max="300"
                  value={form.limits?.email?.maxWords ?? 160}
                  onChange={(e) =>
                    handleChange((prev) => ({
                      ...prev,
                      limits: {
                        ...prev.limits,
                        email: { ...prev.limits.email, maxWords: parseInt(e.target.value) || 160 },
                      },
                    }))
                  }
                  className="w-full bg-slate-900 border border-slate-700 rounded-xl px-2.5 py-1.5 text-xs text-slate-200 font-mono"
                />
              </div>
            </div>
            <p className="text-[11px] text-slate-500">Default: 70–160 words (target: ~75 words).</p>
          </div>

          {/* Follow-up */}
          <div className="p-4 bg-slate-950/40 border border-slate-800/70 rounded-2xl space-y-3">
            <span className="text-xs font-bold text-slate-200 block">Follow-Up Email</span>
            <div className="flex items-center gap-3">
              <div className="flex-1">
                <label className="text-[10px] text-slate-400 block mb-1">Min Words</label>
                <input
                  type="number"
                  min="15"
                  max="50"
                  value={form.limits?.followup?.minWords ?? 25}
                  onChange={(e) =>
                    handleChange((prev) => ({
                      ...prev,
                      limits: {
                        ...prev.limits,
                        followup: { ...prev.limits.followup, minWords: parseInt(e.target.value) || 15 },
                      },
                    }))
                  }
                  className="w-full bg-slate-900 border border-slate-700 rounded-xl px-2.5 py-1.5 text-xs text-slate-200 font-mono"
                />
              </div>
              <div className="flex-1">
                <label className="text-[10px] text-slate-400 block mb-1">Max Words</label>
                <input
                  type="number"
                  min="40"
                  max="120"
                  value={form.limits?.followup?.maxWords ?? 80}
                  onChange={(e) =>
                    handleChange((prev) => ({
                      ...prev,
                      limits: {
                        ...prev.limits,
                        followup: { ...prev.limits.followup, maxWords: parseInt(e.target.value) || 80 },
                      },
                    }))
                  }
                  className="w-full bg-slate-900 border border-slate-700 rounded-xl px-2.5 py-1.5 text-xs text-slate-200 font-mono"
                />
              </div>
            </div>
            <p className="text-[11px] text-slate-500">Default: 25–80 words.</p>
          </div>

          {/* InMail */}
          <div className="p-4 bg-slate-950/40 border border-slate-800/70 rounded-2xl space-y-3">
            <span className="text-xs font-bold text-slate-200 block">LinkedIn InMail</span>
            <div className="flex items-center gap-3">
              <div className="flex-1">
                <label className="text-[10px] text-slate-400 block mb-1">Min Words</label>
                <input
                  type="number"
                  min="20"
                  max="80"
                  value={form.limits?.inmail?.minWords ?? 50}
                  onChange={(e) =>
                    handleChange((prev) => ({
                      ...prev,
                      limits: {
                        ...prev.limits,
                        inmail: { ...prev.limits.inmail, minWords: parseInt(e.target.value) || 20 },
                      },
                    }))
                  }
                  className="w-full bg-slate-900 border border-slate-700 rounded-xl px-2.5 py-1.5 text-xs text-slate-200 font-mono"
                />
              </div>
              <div className="flex-1">
                <label className="text-[10px] text-slate-400 block mb-1">Max Words</label>
                <input
                  type="number"
                  min="70"
                  max="180"
                  value={form.limits?.inmail?.maxWords ?? 120}
                  onChange={(e) =>
                    handleChange((prev) => ({
                      ...prev,
                      limits: {
                        ...prev.limits,
                        inmail: { ...prev.limits.inmail, maxWords: parseInt(e.target.value) || 120 },
                      },
                    }))
                  }
                  className="w-full bg-slate-900 border border-slate-700 rounded-xl px-2.5 py-1.5 text-xs text-slate-200 font-mono"
                />
              </div>
            </div>
            <p className="text-[11px] text-slate-500">Default: 50–120 words.</p>
          </div>

          {/* WhatsApp */}
          <div className="p-4 bg-slate-950/40 border border-slate-800/70 rounded-2xl space-y-3">
            <span className="text-xs font-bold text-slate-200 block">WhatsApp Message</span>
            <div className="flex items-center gap-3">
              <div className="flex-1">
                <label className="text-[10px] text-slate-400 block mb-1">Min Words</label>
                <input
                  type="number"
                  min="10"
                  max="40"
                  value={form.limits?.whatsapp?.minWords ?? 20}
                  onChange={(e) =>
                    handleChange((prev) => ({
                      ...prev,
                      limits: {
                        ...prev.limits,
                        whatsapp: { ...prev.limits.whatsapp, minWords: parseInt(e.target.value) || 10 },
                      },
                    }))
                  }
                  className="w-full bg-slate-900 border border-slate-700 rounded-xl px-2.5 py-1.5 text-xs text-slate-200 font-mono"
                />
              </div>
              <div className="flex-1">
                <label className="text-[10px] text-slate-400 block mb-1">Max Words</label>
                <input
                  type="number"
                  min="30"
                  max="100"
                  value={form.limits?.whatsapp?.maxWords ?? 60}
                  onChange={(e) =>
                    handleChange((prev) => ({
                      ...prev,
                      limits: {
                        ...prev.limits,
                        whatsapp: { ...prev.limits.whatsapp, maxWords: parseInt(e.target.value) || 60 },
                      },
                    }))
                  }
                  className="w-full bg-slate-900 border border-slate-700 rounded-xl px-2.5 py-1.5 text-xs text-slate-200 font-mono"
                />
              </div>
            </div>
            <p className="text-[11px] text-slate-500">Default: 20–60 words.</p>
          </div>

          {/* LinkedIn Note */}
          <div className="p-4 bg-slate-950/40 border border-slate-800/70 rounded-2xl space-y-3">
            <span className="text-xs font-bold text-slate-200 block">LinkedIn Connection Note</span>
            <div className="flex items-center gap-3">
              <div className="flex-1">
                <label className="text-[10px] text-slate-400 block mb-1">Max Words</label>
                <input
                  type="number"
                  min="20"
                  max="80"
                  value={form.limits?.linkedin_note?.maxWords ?? 70}
                  onChange={(e) =>
                    handleChange((prev) => ({
                      ...prev,
                      limits: {
                        ...prev.limits,
                        linkedin_note: { ...prev.limits.linkedin_note, maxWords: parseInt(e.target.value) || 70 },
                      },
                    }))
                  }
                  className="w-full bg-slate-900 border border-slate-700 rounded-xl px-2.5 py-1.5 text-xs text-slate-200 font-mono"
                />
              </div>
              <div className="flex-1">
                <label className="text-[10px] text-slate-400 block mb-1">Max Characters</label>
                <input
                  type="number"
                  min="150"
                  max="300"
                  value={form.limits?.linkedin_note?.maxChars ?? 300}
                  onChange={(e) =>
                    handleChange((prev) => ({
                      ...prev,
                      limits: {
                        ...prev.limits,
                        linkedin_note: { ...prev.limits.linkedin_note, maxChars: parseInt(e.target.value) || 300 },
                      },
                    }))
                  }
                  className="w-full bg-slate-900 border border-slate-700 rounded-xl px-2.5 py-1.5 text-xs text-slate-200 font-mono"
                />
              </div>
            </div>
            <p className="text-[11px] text-slate-500">LinkedIn hard limit: 300 characters.</p>
          </div>
        </div>
      </div>

      {/* SECTION 4: BANNED PHRASES & CLICHES */}
      <div className="p-6 bg-slate-900/60 border border-slate-800/80 rounded-3xl space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between border-b border-slate-800 pb-3 gap-2">
          <div>
            <h3 className="text-sm font-bold text-slate-100 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-amber-400" />
              Banned Words, Buzzwords & Clichés
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Any generated draft containing these words will be rejected by the deterministic checker.
            </p>
          </div>
          <button
            onClick={handleResetBannedPhrases}
            className="text-xs text-amber-400/90 hover:text-amber-300 transition"
          >
            Reset Banned Words
          </button>
        </div>

        {/* Add phrase input */}
        <div className="flex gap-2 max-w-md">
          <input
            type="text"
            placeholder="e.g. out of the box, guru, synergy..."
            value={newBannedPhrase}
            onChange={(e) => setNewBannedPhrase(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && handleAddBannedPhrase()}
            className="flex-1 bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-200 focus:outline-none focus:border-amber-400"
          />
          <button
            onClick={handleAddBannedPhrase}
            className="px-3.5 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold rounded-xl flex items-center gap-1 border border-slate-700"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add</span>
          </button>
        </div>

        {/* Tag chips */}
        <div className="flex flex-wrap gap-2 pt-2">
          {(form.bannedPhrases || []).map((phrase) => (
            <span
              key={phrase}
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-slate-950/80 border border-slate-800 text-xs text-slate-300 font-mono group hover:border-slate-700"
            >
              <span>{phrase}</span>
              <button
                onClick={() => handleRemoveBannedPhrase(phrase)}
                className="text-slate-500 hover:text-red-400 transition"
                title="Remove phrase"
              >
                ×
              </button>
            </span>
          ))}
        </div>
      </div>

      {/* SECTION 5: CUSTOM STYLE GUIDELINES */}
      <div className="p-6 bg-slate-900/60 border border-slate-800/80 rounded-3xl space-y-4">
        <div className="border-b border-slate-800 pb-3">
          <h3 className="text-sm font-bold text-slate-100 flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-amber-400" />
            Custom Tone & Persona Directives
          </h3>
          <p className="text-xs text-slate-400 mt-0.5">
            Additional instructions appended to the LLM system prompt. Use this to focus on specific strengths or personality traits.
          </p>
        </div>

        <textarea
          rows={3}
          placeholder="e.g. Focus on high-throughput backend services and cloud infrastructure savings. Avoid formal corporate jargon; sound like a technical founder."
          value={form.styleGuidelines || ""}
          onChange={(e) =>
            handleChange((prev) => ({
              ...prev,
              styleGuidelines: e.target.value,
            }))
          }
          className="w-full bg-slate-950 border border-slate-700 rounded-2xl p-4 text-xs text-slate-200 placeholder:text-slate-600 focus:outline-none focus:border-amber-400 font-sans leading-relaxed"
        />
      </div>

      {/* SECTION 6: SIGNATURE & CONTACT DETAILS */}
      <div className="p-6 bg-slate-900/60 border border-slate-800/80 rounded-3xl space-y-5">
        <div className="border-b border-slate-800 pb-3">
          <h3 className="text-sm font-bold text-slate-100 flex items-center gap-2">
            <Lock className="w-4 h-4 text-amber-400" />
            Deterministic Signature & Contact Details
          </h3>
          <p className="text-xs text-slate-400 mt-0.5">
            The signature is attached deterministically outside of LLM generation so candidate details are never hallucinated.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="space-y-4">
            <div>
              <label className="text-xs font-semibold text-slate-300 block mb-1.5">Sign-off Salutation</label>
              <input
                type="text"
                placeholder="Best, / Regards, / Cheers,"
                value={form.signature?.signoff || "Best,"}
                onChange={(e) =>
                  handleChange((prev) => ({
                    ...prev,
                    signature: { ...prev.signature, signoff: e.target.value },
                  }))
                }
                className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-200 focus:outline-none focus:border-amber-400"
              />
            </div>

            <div className="space-y-2">
              <label className="text-xs font-semibold text-slate-300 block">Include Contact Badges in Signature</label>
              <div className="space-y-2">
                {[
                  { key: "includePhone", label: "Candidate Phone Number" },
                  { key: "includeLinkedin", label: "LinkedIn Profile URL" },
                  { key: "includeGithub", label: "GitHub Profile URL" },
                ].map(({ key, label }) => {
                  const checked = (form.signature as any)?.[key] ?? true;
                  return (
                    <label
                      key={key}
                      className="flex items-center gap-2.5 text-xs text-slate-300 cursor-pointer select-none"
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(e) =>
                          handleChange((prev) => ({
                            ...prev,
                            signature: { ...prev.signature, [key]: e.target.checked },
                          }))
                        }
                        className="rounded border-slate-700 bg-slate-950 text-amber-500 focus:ring-0"
                      />
                      <span>{label}</span>
                    </label>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Custom links */}
          <div className="space-y-3">
            <label className="text-xs font-semibold text-slate-300 block">Custom Portfolio & Project Links</label>
            <div className="space-y-2">
              {(form.signature?.customLinks || []).map((link, idx) => (
                <div key={idx} className="flex items-center gap-2 p-2 bg-slate-950 rounded-xl border border-slate-800 text-xs">
                  <span className="font-semibold text-slate-200">{link.label}:</span>
                  <span className="text-slate-400 font-mono truncate flex-1">{link.url}</span>
                  <button
                    onClick={() => handleRemoveCustomLink(idx)}
                    className="text-slate-500 hover:text-red-400 p-1"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}

              <div className="flex gap-2 pt-1">
                <input
                  type="text"
                  placeholder="Label (e.g. Portfolio)"
                  value={newLink.label}
                  onChange={(e) => setNewLink((p) => ({ ...p, label: e.target.value }))}
                  className="w-1/3 bg-slate-950 border border-slate-700 rounded-xl px-2.5 py-1.5 text-xs text-slate-200"
                />
                <input
                  type="url"
                  placeholder="https://..."
                  value={newLink.url}
                  onChange={(e) => setNewLink((p) => ({ ...p, url: e.target.value }))}
                  className="flex-1 bg-slate-950 border border-slate-700 rounded-xl px-2.5 py-1.5 text-xs text-slate-200"
                />
                <button
                  onClick={handleAddCustomLink}
                  className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold rounded-xl border border-slate-700"
                >
                  Add
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Floating Save Action Bar */}
      {hasChanges && (
        <div className="sticky bottom-6 z-20 max-w-xl mx-auto p-4 bg-slate-900/90 backdrop-blur-md border border-amber-500/50 rounded-2xl shadow-2xl flex items-center justify-between gap-4 animate-in fade-in slide-in-from-bottom-3 duration-200">
          <div className="flex items-center gap-2 text-xs text-amber-400 font-medium">
            <span className="w-2 h-2 rounded-full bg-amber-400 animate-ping" />
            <span>You have unsaved configuration changes.</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => {
                if (serverConfig) setForm(serverConfig);
                setHasChanges(false);
              }}
              className="px-3 py-1.5 text-xs text-slate-400 hover:text-slate-200 transition"
            >
              Discard
            </button>
            <button
              onClick={handleSave}
              disabled={isSaving}
              className="px-4 py-1.5 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs rounded-xl transition shadow-md shadow-amber-500/20"
            >
              {isSaving ? "Saving..." : "Save Changes"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

