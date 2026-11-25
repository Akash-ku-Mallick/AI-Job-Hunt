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
  Layers,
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
import { useConfirm } from "@/components/ui/ConfirmModalProvider";
import DarkSelect from "@/components/ui/DarkSelect";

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
  const confirm = useConfirm();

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

  const handleResetBannedPhrases = async () => {
    const ok = await confirm({
      title: "Reset Banned Phrases",
      description: "Reset banned phrases to default recommendations? Any custom phrases will be replaced.",
      confirmText: "Reset Defaults",
      variant: "warning",
    });
    if (!ok) return;

    handleChange((prev) => ({
      ...prev,
      bannedPhrases: DEFAULT_BANNED_PHRASES,
    }));
    toast.success("Banned phrases reset to defaults.");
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

  const handleResetAll = async () => {
    const ok = await confirm({
      title: "Restore Default Configuration",
      description: "Restore all outreach settings to factory defaults? Any customizations will be lost.",
      confirmText: "Restore Defaults",
      variant: "danger",
    });
    if (!ok) return;

    setForm({ ...DEFAULT_JD_OUTREACH_CONFIG });
    setHasChanges(true);
    toast.success("Defaults loaded. Click Save Changes to commit.");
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
    <div className="space-y-6 pb-16">
      {/* RLS Security Banner */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between p-3.5 bg-[var(--surface)] border border-[var(--border-hairline)] rounded-xl gap-3">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-lg bg-white/[0.04] border border-white/[0.08] text-slate-300 flex items-center justify-center shrink-0">
            <ShieldCheck className="w-4 h-4" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold text-white">Application-level isolation active</span>
              <span className="text-[10px] font-mono bg-white/[0.04] text-slate-400 px-2 py-0.5 rounded-md border border-white/[0.08]">user_id scoped</span>
            </div>
            <p className="text-xs text-slate-400 mt-0.5">
              These outreach parameters are isolated to your account in MongoDB and govern all email, WhatsApp, and InMail drafts.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            onClick={handleResetAll}
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs text-slate-400 hover:text-slate-200 bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] rounded-lg transition-colors"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset defaults</span>
          </button>
          <button
            onClick={handleSave}
            disabled={isSaving || !hasChanges}
            className={`flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-lg transition-colors ${
              hasChanges
                ? "bg-blue-600 hover:bg-blue-500 text-white"
                : "bg-white/[0.02] text-slate-600 border border-white/[0.04] cursor-not-allowed"
            }`}
          >
            <Save className="w-3.5 h-3.5" />
            <span>{isSaving ? "Saving..." : hasChanges ? "Save changes" : "Saved"}</span>
          </button>
        </div>
      </div>

      {/* Grid: Main Sections */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
        
        {/* SECTION 1: ARCHETYPES & STRATEGY */}
        <div className="p-5 bg-[var(--surface)] border border-[var(--border-hairline)] rounded-xl space-y-4 shadow-sm">
          <div className="flex items-center justify-between border-b border-white/[0.06] pb-3">
            <div>
              <h3 className="text-xs font-semibold text-slate-100 flex items-center gap-2">
                <Layers className="w-3.5 h-3.5 text-slate-400" />
                Writing archetypes
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">Toggle allowed AI message frameworks and define default preference.</p>
            </div>
          </div>

          <div className="space-y-2.5">
            {(Object.keys(ARCHETYPE_DESCRIPTIONS) as OutreachArchetype[]).map((archKey) => {
              const meta = ARCHETYPE_DESCRIPTIONS[archKey];
              const isEnabled = form.archetypes?.enabled?.includes(archKey) ?? true;
              return (
                <div
                  key={archKey}
                  onClick={() => toggleArchetype(archKey)}
                  className={`p-3 rounded-lg border transition-colors cursor-pointer select-none ${
                    isEnabled
                      ? "bg-white/[0.06] border-white/[0.12] text-slate-200"
                      : "bg-black/20 border-white/[0.04] text-slate-500 opacity-60"
                  }`}
                >
                  <div className="flex items-center justify-between mb-1">
                    <div className="flex items-center gap-2">
                      <div
                        className={`w-3.5 h-3.5 rounded border flex items-center justify-center ${
                          isEnabled
                            ? "bg-blue-600 border-blue-500 text-white"
                            : "border-slate-700 bg-black/40"
                        }`}
                      >
                        {isEnabled && <CheckCircle2 className="w-3 h-3 stroke-[3]" />}
                      </div>
                      <span className="text-xs font-medium text-slate-200">{meta.name}</span>
                    </div>
                    <span className="text-[10px] font-mono px-2 py-0.5 rounded-md bg-white/[0.04] border border-white/[0.08] text-slate-300">
                      {meta.tag}
                    </span>
                  </div>
                  <p className="text-xs text-slate-400 pl-5">{meta.description}</p>
                  <p className="text-[11px] text-slate-500 pl-5 mt-1 italic font-mono">{meta.example}</p>
                </div>
              );
            })}
          </div>

          {/* Archetype Preference */}
          <div className="pt-2 border-t border-white/[0.06] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <label className="text-xs font-medium text-slate-300">Default archetype strategy</label>
              <p className="text-[11px] text-slate-500">Pick a forced archetype or rotate dynamically.</p>
            </div>
            <div className="w-full sm:w-64">
              <DarkSelect
                instanceId="jd-config-archetype-select"
                options={[
                  { value: "random", label: "Dynamic rotation (random)" },
                  ...(form.archetypes?.enabled || []).map((a) => ({
                    value: a,
                    label: `Always use ${ARCHETYPE_DESCRIPTIONS[a]?.name || a}`,
                  })),
                ]}
                value={form.archetypes?.preference || "random"}
                onChange={(val) =>
                  handleChange((prev) => ({
                    ...prev,
                    archetypes: { ...prev.archetypes, preference: val as any },
                  }))
                }
                compact
              />
            </div>
          </div>
        </div>

        {/* SECTION 2: OPENER STYLE & INFERENCE MODEL */}
        <div className="space-y-6">
          
          {/* Opener Style */}
          <div className="p-5 bg-[var(--surface)] border border-[var(--border-hairline)] rounded-xl space-y-3.5 shadow-sm">
            <div className="border-b border-white/[0.06] pb-2.5">
              <h3 className="text-xs font-semibold text-slate-100 flex items-center gap-2">
                <Sliders className="w-3.5 h-3.5 text-slate-400" />
                Opener hook style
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
                    className={`flex items-start gap-2.5 p-2.5 rounded-lg border transition-colors cursor-pointer ${
                      selected
                        ? "bg-white/[0.08] border-white/[0.14] text-slate-200"
                        : "bg-black/20 border-white/[0.04] text-slate-400 hover:bg-white/[0.02]"
                    }`}
                  >
                    <input
                      type="radio"
                      name="openerPreference"
                      checked={selected}
                      onChange={() => {}}
                      className="mt-0.5 text-blue-500 focus:ring-0 cursor-pointer"
                    />
                    <div>
                      <div className="text-xs font-medium text-slate-200">{opt.label}</div>
                      <div className="text-[11px] text-slate-400 mt-0.5">{opt.desc}</div>
                    </div>
                  </label>
                );
              })}
            </div>
          </div>

          {/* AI Model & Generation Engine */}
          <div className="p-5 bg-[var(--surface)] border border-[var(--border-hairline)] rounded-xl space-y-3.5 shadow-sm">
            <div className="border-b border-white/[0.06] pb-2.5">
              <h3 className="text-xs font-semibold text-slate-100 flex items-center gap-2">
                <Sliders className="w-3.5 h-3.5 text-slate-400" />
                LLM inference & generation engine
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">Model parameters driving outreach generation via Groq.</p>
            </div>

            <div className="space-y-3">
              <div>
                <label className="text-xs font-medium text-slate-300 block mb-1">Writer model</label>
                <DarkSelect
                  instanceId="jd-config-writer-model"
                  options={AVAILABLE_MODELS.map((m) => ({
                    value: m.id,
                    label: `${m.name} — [${m.badge}]`,
                  }))}
                  value={form.aiModel?.model || "openai/gpt-oss-120b"}
                  onChange={(val) =>
                    handleChange((prev) => ({
                      ...prev,
                      aiModel: { ...prev.aiModel, model: val },
                    }))
                  }
                />
              </div>

              <div>
                <div className="flex justify-between items-center mb-1">
                  <label className="text-xs font-medium text-slate-300">Creativity / Temperature</label>
                  <span className="text-xs font-mono text-slate-200 font-medium">{form.aiModel?.temperature ?? 0.8}</span>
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
                  className="w-full accent-blue-500 cursor-pointer"
                />
                <div className="flex justify-between text-[10px] text-slate-500 font-mono mt-0.5">
                  <span>0.2 (strict)</span>
                  <span>0.8 (balanced)</span>
                  <span>1.0 (creative)</span>
                </div>
              </div>

              <div className="pt-2 border-t border-white/[0.06] flex items-center justify-between">
                <div>
                  <span className="text-xs font-medium text-slate-300 block">Default JD automation mode</span>
                  <span className="text-[11px] text-slate-500">Choose between heuristic parsing or deep AI outreach generation.</span>
                </div>
                <div className="w-56 shrink-0">
                  <DarkSelect
                    instanceId="jd-config-default-mode"
                    compact
                    options={[
                      { value: "full", label: "Full AI draft generation" },
                      { value: "fast", label: "Fast heuristic only" },
                    ]}
                    value={form.aiModel?.defaultMode || "full"}
                    onChange={(val) =>
                      handleChange((prev) => ({
                        ...prev,
                        aiModel: { ...prev.aiModel, defaultMode: val as any },
                      }))
                    }
                  />
                </div>
              </div>
            </div>
          </div>

        </div>

      </div>

      {/* SECTION 3: WORD LIMITS & CONSTRAINTS */}
      <div className="p-5 bg-[var(--surface)] border border-[var(--border-hairline)] rounded-xl space-y-4 shadow-sm">
        <div className="flex items-center justify-between border-b border-white/[0.06] pb-2.5">
          <div>
            <h3 className="text-xs font-semibold text-slate-100 flex items-center gap-2">
              <Sliders className="w-3.5 h-3.5 text-slate-400" />
              Word count & channel constraints
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              The deterministic checker rejects drafts outside these limits and triggers an automatic repair pass.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {/* Email */}
          <div className="p-3 bg-black/20 border border-white/[0.06] rounded-lg space-y-2.5">
            <span className="text-xs font-medium text-slate-200 block">Cold email</span>
            <div className="flex items-center gap-2.5">
              <div className="flex-1">
                <label className="text-[10px] text-slate-400 block mb-1">Min words</label>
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
                  className="w-full bg-black/30 border border-white/[0.08] rounded-md px-2 py-1 text-xs text-slate-200 font-mono"
                />
              </div>
              <div className="flex-1">
                <label className="text-[10px] text-slate-400 block mb-1">Max words</label>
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
                  className="w-full bg-black/30 border border-white/[0.08] rounded-md px-2 py-1 text-xs text-slate-200 font-mono"
                />
              </div>
            </div>
            <p className="text-[11px] font-mono text-slate-500">Target: ~75 words (70–160)</p>
          </div>

          {/* Follow-up */}
          <div className="p-3 bg-black/20 border border-white/[0.06] rounded-lg space-y-2.5">
            <span className="text-xs font-medium text-slate-200 block">Follow-up email</span>
            <div className="flex items-center gap-2.5">
              <div className="flex-1">
                <label className="text-[10px] text-slate-400 block mb-1">Min words</label>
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
                  className="w-full bg-black/30 border border-white/[0.08] rounded-md px-2 py-1 text-xs text-slate-200 font-mono"
                />
              </div>
              <div className="flex-1">
                <label className="text-[10px] text-slate-400 block mb-1">Max words</label>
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
                  className="w-full bg-black/30 border border-white/[0.08] rounded-md px-2 py-1 text-xs text-slate-200 font-mono"
                />
              </div>
            </div>
            <p className="text-[11px] font-mono text-slate-500">Target: 25–80 words</p>
          </div>

          {/* InMail */}
          <div className="p-3 bg-black/20 border border-white/[0.06] rounded-lg space-y-2.5">
            <span className="text-xs font-medium text-slate-200 block">LinkedIn InMail</span>
            <div className="flex items-center gap-2.5">
              <div className="flex-1">
                <label className="text-[10px] text-slate-400 block mb-1">Min words</label>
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
                  className="w-full bg-black/30 border border-white/[0.08] rounded-md px-2 py-1 text-xs text-slate-200 font-mono"
                />
              </div>
              <div className="flex-1">
                <label className="text-[10px] text-slate-400 block mb-1">Max words</label>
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
                  className="w-full bg-black/30 border border-white/[0.08] rounded-md px-2 py-1 text-xs text-slate-200 font-mono"
                />
              </div>
            </div>
            <p className="text-[11px] font-mono text-slate-500">Target: 50–120 words</p>
          </div>

          {/* WhatsApp */}
          <div className="p-3 bg-black/20 border border-white/[0.06] rounded-lg space-y-2.5">
            <span className="text-xs font-medium text-slate-200 block">WhatsApp message</span>
            <div className="flex items-center gap-2.5">
              <div className="flex-1">
                <label className="text-[10px] text-slate-400 block mb-1">Min words</label>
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
                  className="w-full bg-black/30 border border-white/[0.08] rounded-md px-2 py-1 text-xs text-slate-200 font-mono"
                />
              </div>
              <div className="flex-1">
                <label className="text-[10px] text-slate-400 block mb-1">Max words</label>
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
                  className="w-full bg-black/30 border border-white/[0.08] rounded-md px-2 py-1 text-xs text-slate-200 font-mono"
                />
              </div>
            </div>
            <p className="text-[11px] font-mono text-slate-500">Target: 20–60 words</p>
          </div>

          {/* LinkedIn Note */}
          <div className="p-3 bg-black/20 border border-white/[0.06] rounded-lg space-y-2.5">
            <span className="text-xs font-medium text-slate-200 block">LinkedIn connection note</span>
            <div className="flex items-center gap-2.5">
              <div className="flex-1">
                <label className="text-[10px] text-slate-400 block mb-1">Max words</label>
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
                  className="w-full bg-black/30 border border-white/[0.08] rounded-md px-2 py-1 text-xs text-slate-200 font-mono"
                />
              </div>
              <div className="flex-1">
                <label className="text-[10px] text-slate-400 block mb-1">Max chars</label>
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
                  className="w-full bg-black/30 border border-white/[0.08] rounded-md px-2 py-1 text-xs text-slate-200 font-mono"
                />
              </div>
            </div>
            <p className="text-[11px] font-mono text-slate-500">Hard limit: 300 characters</p>
          </div>
        </div>
      </div>

      {/* SECTION 4: BANNED PHRASES & CLICHES */}
      <div className="p-5 bg-[var(--surface)] border border-[var(--border-hairline)] rounded-xl space-y-3.5 shadow-sm">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between border-b border-white/[0.06] pb-2.5 gap-2">
          <div>
            <h3 className="text-xs font-semibold text-slate-100 flex items-center gap-2">
              <AlertCircle className="w-3.5 h-3.5 text-slate-400" />
              Banned words & clichés
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Any generated draft containing these words will be rejected by the deterministic checker.
            </p>
          </div>
          <button
            onClick={handleResetBannedPhrases}
            className="text-xs text-slate-400 hover:text-white transition-colors"
          >
            Reset defaults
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
            className="flex-1 bg-black/30 border border-white/[0.08] rounded-lg px-3 py-1.5 text-xs font-mono text-slate-200 focus:outline-none focus:border-white/20"
          />
          <button
            onClick={handleAddBannedPhrase}
            className="px-3 py-1.5 bg-white/[0.04] hover:bg-white/[0.08] text-slate-200 text-xs font-medium rounded-lg flex items-center gap-1 border border-white/[0.08] transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add</span>
          </button>
        </div>

        {/* Tag chips */}
        <div className="flex flex-wrap gap-1.5 pt-1">
          {(form.bannedPhrases || []).map((phrase) => (
            <span
              key={phrase}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-white/[0.04] border border-white/[0.08] text-xs text-slate-300 font-mono group hover:border-white/[0.14]"
            >
              <span>{phrase}</span>
              <button
                onClick={() => handleRemoveBannedPhrase(phrase)}
                className="text-slate-500 hover:text-rose-400 transition-colors"
                title="Remove phrase"
              >
                ×
              </button>
            </span>
          ))}
        </div>
      </div>

      {/* SECTION 5: CUSTOM STYLE GUIDELINES */}
      <div className="p-5 bg-[var(--surface)] border border-[var(--border-hairline)] rounded-xl space-y-3.5 shadow-sm">
        <div className="border-b border-white/[0.06] pb-2.5">
          <h3 className="text-xs font-semibold text-slate-100 flex items-center gap-2">
            <Sliders className="w-3.5 h-3.5 text-slate-400" />
            Custom tone & persona directives
          </h3>
          <p className="text-xs text-slate-400 mt-0.5">
            Additional instructions appended to the LLM system prompt. Focus on specific strengths or personality traits.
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
          className="w-full bg-black/30 border border-white/[0.08] rounded-lg p-3 text-xs text-slate-200 placeholder:text-slate-500 focus:outline-none focus:border-white/20 font-sans leading-relaxed"
        />
      </div>

      {/* SECTION 6: SIGNATURE & CONTACT DETAILS */}
      <div className="p-5 bg-[var(--surface)] border border-[var(--border-hairline)] rounded-xl space-y-4 shadow-sm">
        <div className="border-b border-white/[0.06] pb-2.5">
          <h3 className="text-xs font-semibold text-slate-100 flex items-center gap-2">
            <Lock className="w-3.5 h-3.5 text-slate-400" />
            Deterministic signature & contact details
          </h3>
          <p className="text-xs text-slate-400 mt-0.5">
            The signature is attached deterministically outside of LLM generation so candidate details are never hallucinated.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <div className="space-y-3">
            <div>
              <label className="text-xs font-medium text-slate-300 block mb-1">Sign-off salutation</label>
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
                className="w-full bg-black/30 border border-white/[0.08] rounded-lg px-3 py-1.5 text-xs text-slate-200 focus:outline-none focus:border-white/20 font-mono"
              />
            </div>

            <div className="space-y-2">
              <label className="text-xs font-medium text-slate-300 block">Include contact badges</label>
              <div className="space-y-1.5">
                {[
                  { key: "includePhone", label: "Candidate phone number" },
                  { key: "includeLinkedin", label: "LinkedIn profile URL" },
                  { key: "includeGithub", label: "GitHub profile URL" },
                ].map(({ key, label }) => {
                  const checked = (form.signature as any)?.[key] ?? true;
                  return (
                    <label
                      key={key}
                      className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer select-none"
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
                        className="w-3.5 h-3.5 rounded border-slate-700 bg-black/40 text-blue-500 focus:ring-0 cursor-pointer"
                      />
                      <span>{label}</span>
                    </label>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Custom links */}
          <div className="space-y-2.5">
            <label className="text-xs font-medium text-slate-300 block">Custom portfolio & project links</label>
            <div className="space-y-1.5">
              {(form.signature?.customLinks || []).map((link, idx) => (
                <div key={idx} className="flex items-center gap-2 p-2 bg-black/20 rounded-lg border border-white/[0.06] text-xs">
                  <span className="font-medium text-slate-200">{link.label}:</span>
                  <span className="text-slate-400 font-mono truncate flex-1">{link.url}</span>
                  <button
                    onClick={() => handleRemoveCustomLink(idx)}
                    className="text-slate-500 hover:text-rose-400 p-1 transition-colors"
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
                  className="w-1/3 bg-black/30 border border-white/[0.08] rounded-lg px-2.5 py-1.5 text-xs text-slate-200 font-mono"
                />
                <input
                  type="url"
                  placeholder="https://..."
                  value={newLink.url}
                  onChange={(e) => setNewLink((p) => ({ ...p, url: e.target.value }))}
                  className="flex-1 bg-black/30 border border-white/[0.08] rounded-lg px-2.5 py-1.5 text-xs text-slate-200 font-mono"
                />
                <button
                  onClick={handleAddCustomLink}
                  className="px-3 py-1.5 bg-white/[0.04] hover:bg-white/[0.08] text-slate-200 text-xs font-medium rounded-lg border border-white/[0.08] transition-colors"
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
        <div className="sticky bottom-6 z-20 max-w-lg mx-auto p-3 bg-black/80 backdrop-blur-md border border-white/[0.12] rounded-xl shadow-xl flex items-center justify-between gap-4 animate-in fade-in slide-in-from-bottom-2 duration-150">
          <div className="flex items-center gap-2 text-xs text-slate-300 font-medium">
            <span className="w-1.5 h-1.5 rounded-full bg-blue-400" />
            <span>Unsaved configuration changes</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => {
                if (serverConfig) setForm(serverConfig);
                setHasChanges(false);
              }}
              className="px-2.5 py-1 text-xs text-slate-400 hover:text-slate-200 transition-colors"
            >
              Discard
            </button>
            <button
              onClick={handleSave}
              disabled={isSaving}
              className="px-3.5 py-1 bg-blue-600 hover:bg-blue-500 text-white font-medium text-xs rounded-lg transition-colors"
            >
              {isSaving ? "Saving..." : "Save changes"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

