"use client";

import { useState, useEffect } from "react";
import { Sparkles, Save, X, Edit2, RotateCcw, Loader2 } from "lucide-react";
import toast from "react-hot-toast";
import { DEFAULT_SYSTEM_PROMPT } from "@/app/lib/defaultPrompt";

export default function AIPromptConfigurator() {
  const [prompt, setPrompt] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [editPrompt, setEditPrompt] = useState("");

  useEffect(() => {
    fetchPrompt();
  }, []);

  const fetchPrompt = async () => {
    try {
      const res = await fetch("/api/jd-automation/prompt/config");
      if (res.ok) {
        const data = await res.json();
        setPrompt(data.prompt || DEFAULT_SYSTEM_PROMPT);
        setEditPrompt(data.prompt || DEFAULT_SYSTEM_PROMPT);
      } else {
        toast.error("Failed to fetch system prompt config.");
      }
    } catch (error) {
      console.error("Failed to fetch prompt config", error);
      toast.error("Error connecting to server.");
    } finally {
      setIsLoading(false);
    }
  };

  const handleSave = async () => {
    if (!editPrompt.trim()) {
      toast.error("Prompt cannot be empty");
      return;
    }
    setIsSaving(true);
    try {
      const res = await fetch("/api/jd-automation/prompt/config", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt: editPrompt.trim() }),
      });

      if (res.ok) {
        const data = await res.json();
        setPrompt(editPrompt.trim());
        setIsEditing(false);
        toast.success(data.message || "AI Refine prompt saved!");
      } else {
        const err = await res.json();
        toast.error(err.error || "Failed to save configuration.");
      }
    } catch (error) {
      toast.error("Error saving configuration");
    } finally {
      setIsSaving(false);
    }
  };

  const handleResetToDefault = () => {
    if (confirm("Are you sure you want to restore the default system prompt? This will replace your customized prompt.")) {
      setEditPrompt(DEFAULT_SYSTEM_PROMPT);
      if (!isEditing) {
        setIsEditing(true);
      }
      toast.success("Default prompt loaded into editor. Click Save to apply.");
    }
  };

  const handleCancel = () => {
    setEditPrompt(prompt);
    setIsEditing(false);
  };

  if (isLoading) {
    return (
      <div className="p-6 bg-slate-900/80 rounded-3xl border border-slate-800 text-slate-400 text-xs font-mono flex items-center gap-2">
        <Loader2 className="w-4 h-4 animate-spin text-amber-500" />
        <span>Loading AI Refiner Config...</span>
      </div>
    );
  }

  return (
    <div className="bg-slate-900/80 border border-slate-800/80 rounded-3xl p-6 shadow-xl space-y-6">
      <div className="flex justify-between items-center border-b border-slate-800 pb-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-amber-500/10 border border-amber-500/20 text-amber-400 flex items-center justify-center">
            <Sparkles size={20} className="animate-pulse" />
          </div>
          <div>
            <h2 className="text-lg font-bold text-white tracking-tight">AI Outreach System Prompt</h2>
            <p className="text-slate-400 text-xs mt-0.5">Configure system prompts for email drafting and refinements.</p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {isEditing ? (
            <>
              <button
                onClick={handleSave}
                disabled={isSaving}
                className="bg-emerald-500 hover:bg-emerald-600 disabled:opacity-50 text-slate-950 font-bold px-3 py-1.5 rounded-xl text-xs flex items-center gap-1 transition-all active:scale-95 cursor-pointer"
              >
                {isSaving ? <Loader2 className="w-3 h-3 animate-spin" /> : <Save size={12} />}
                Save
              </button>
              <button
                onClick={handleCancel}
                disabled={isSaving}
                className="bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold px-3 py-1.5 rounded-xl text-xs flex items-center gap-1 transition-all active:scale-95 cursor-pointer"
              >
                <X size={12} />
                Cancel
              </button>
            </>
          ) : (
            <button
              onClick={() => setIsEditing(true)}
              className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold px-3 py-1.5 rounded-xl text-xs flex items-center gap-1 transition-all active:scale-95 cursor-pointer"
            >
              <Edit2 size={12} />
              Edit
            </button>
          )}
        </div>
      </div>

      <div className="space-y-4">
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <label className="text-[11px] font-bold text-slate-400 uppercase tracking-wide">
              Email Refinement System Instruction Prompt
            </label>
            {isEditing && (
              <button
                type="button"
                onClick={handleResetToDefault}
                className="text-[10px] text-amber-500 hover:text-amber-400 flex items-center gap-1 font-semibold transition-all"
              >
                <RotateCcw size={10} />
                Reset to Default
              </button>
            )}
          </div>
          <textarea
            rows={10}
            value={editPrompt}
            onChange={(e) => setEditPrompt(e.target.value)}
            disabled={!isEditing}
            className="w-full bg-slate-950 border border-slate-800 disabled:border-slate-900 hover:border-slate-700 disabled:hover:border-slate-900 focus:border-amber-500 disabled:text-slate-400 rounded-2xl p-4 text-xs font-mono leading-relaxed outline-none transition-all resize-y"
            placeholder="System prompt for email refining..."
          />
        </div>

        <div className="bg-slate-950/40 border border-slate-800/40 rounded-2xl p-4 flex gap-3 items-start">
          <div className="p-1 rounded bg-amber-500/10 border border-amber-500/20 text-amber-400 mt-0.5">
            <Sparkles size={12} />
          </div>
          <div className="text-[10px] text-slate-400 leading-relaxed">
            <span className="font-bold text-slate-300">Outbox Refiner Note:</span> This prompt governs how the AI refines outreach emails generated by the JD Automation scraper. Keep the rules clear and explicitly instruct the LLM to preserve the layout structure (salutation, paragraphs, and sign-off).
          </div>
        </div>
      </div>
    </div>
  );
}
