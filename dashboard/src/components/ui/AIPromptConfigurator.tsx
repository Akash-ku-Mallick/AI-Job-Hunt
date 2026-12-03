"use client";

import ConfigCardHeader from "./ConfigCardHeader";
import { useState } from "react";
import { Sparkles, Save, X, Edit2, RotateCcw, Loader2 } from "lucide-react";
import toast from "react-hot-toast";
import { DEFAULT_SYSTEM_PROMPT } from "@/app/lib/defaultPrompt";
import { useGetAiPromptConfigQuery, useUpdateAiPromptConfigMutation } from "@/lib/store/api/configsApi";
import { useConfirm } from "@/components/ui/ConfirmModalProvider";
import { getApiErrorMessage } from "@/lib/apiError";

export default function AIPromptConfigurator() {
  const { data: configData, isLoading } = useGetAiPromptConfigQuery();
  const [updateAiPromptConfig, { isLoading: isSaving }] = useUpdateAiPromptConfigMutation();
  const confirm = useConfirm();

  const [savedPrompt, setSavedPrompt] = useState<string | null>(null);
  const [isEditing, setIsEditing] = useState(false);
  const [editPrompt, setEditPrompt] = useState("");

  const remotePrompt =
    typeof configData?.prompt === "string"
      ? configData.prompt
      : configData?.systemPrompt || DEFAULT_SYSTEM_PROMPT;
  const prompt = savedPrompt ?? remotePrompt;

  const startEditing = () => {
    setEditPrompt(prompt);
    setIsEditing(true);
  };

  const handleSave = async () => {
    if (!editPrompt.trim()) {
      toast.error("Prompt cannot be empty");
      return;
    }
    try {
      const next = editPrompt.trim();
      await updateAiPromptConfig({ systemPrompt: next }).unwrap();
      setSavedPrompt(next);
      setIsEditing(false);
      toast.success("AI Refine prompt saved");
    } catch (error: unknown) {
      toast.error(getApiErrorMessage(error, "Failed to save configuration"));
    }
  };

  const handleResetToDefault = async () => {
    const ok = await confirm({
      title: "Restore default system prompt",
      description: "Restore the default system prompt and replace your customized prompt.",
      confirmText: "Restore default",
      variant: "warning",
    });
    if (!ok) return;

    setEditPrompt(DEFAULT_SYSTEM_PROMPT);
    if (!isEditing) {
      setIsEditing(true);
    }
    toast.success("Default prompt loaded into editor");
  };

  const handleCancel = () => {
    setEditPrompt(prompt);
    setIsEditing(false);
  };

  if (isLoading) {
    return (
      <div className="p-6 bg-[#121622] rounded-2xl border border-white/[0.08] text-[#7a8296] text-xs font-mono flex items-center gap-2">
        <Loader2 className="w-4 h-4 animate-spin text-blue-400" />
        <span>Loading AI prompt configuration</span>
      </div>
    );
  }

  return (
    <div className="bg-[#121622] border border-white/[0.08] rounded-2xl p-5 sm:p-6 space-y-5">
      <ConfigCardHeader
        icon={<Sparkles size={18} strokeWidth={1.5} />}
        iconClassName="bg-[#1a1f2e] border-white/[0.08] text-amber-400"
        title="AI outreach system prompt"
        description="System instructions for email drafting and outbox refinements."
      >
          {isEditing ? (
            <>
              <button
                onClick={handleSave}
                disabled={isSaving}
                className="bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white font-medium px-3 py-1.5 min-h-9 sm:min-h-0 rounded-lg text-xs flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                {isSaving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save size={13} strokeWidth={1.5} />}
                Save
              </button>
              <button
                onClick={handleCancel}
                disabled={isSaving}
                className="bg-[#1a1f2e] hover:bg-white/[0.08] border border-white/[0.08] text-[#a3a9b8] hover:text-[#eef0f5] font-medium px-3 py-1.5 rounded-lg text-xs flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <X size={13} strokeWidth={1.5} />
                Cancel
              </button>
            </>
          ) : (
            <button
              onClick={startEditing}
              className="bg-[#1a1f2e] hover:bg-white/[0.08] border border-white/[0.08] text-[#eef0f5] font-medium px-3 py-1.5 min-h-9 sm:min-h-0 rounded-lg text-xs flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <Edit2 size={13} strokeWidth={1.5} />
              Edit
            </button>
          )}
      </ConfigCardHeader>

      <div className="space-y-4">
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <label className="text-xs font-medium text-[#a3a9b8]">
              Email refinement instruction prompt
            </label>
            {isEditing && (
              <button
                type="button"
                onClick={handleResetToDefault}
                className="text-xs text-[#a3a9b8] hover:text-[#eef0f5] flex items-center gap-1 font-medium transition-colors cursor-pointer"
              >
                <RotateCcw size={12} strokeWidth={1.5} />
                Reset to default
              </button>
            )}
          </div>
          <textarea
            rows={10}
            value={isEditing ? editPrompt : prompt}
            onChange={(e) => setEditPrompt(e.target.value)}
            disabled={!isEditing}
            className="w-full bg-[#0d1018] border border-white/[0.08] disabled:border-white/[0.05] hover:border-white/[0.14] focus:border-blue-500/60 disabled:text-[#7a8296] rounded-xl p-3.5 text-xs font-mono text-[#eef0f5] leading-relaxed outline-none transition-colors resize-y"
            placeholder="System prompt for email refining"
          />
        </div>

        <div className="bg-[#0d1018] border border-white/[0.06] rounded-xl p-3.5 flex gap-3 items-start">
          <div className="p-1.5 rounded-lg bg-[#1a1f2e] border border-white/[0.08] text-amber-400 shrink-0">
            <Sparkles size={13} strokeWidth={1.5} />
          </div>
          <p className="text-xs text-[#7a8296] leading-relaxed">
            <span className="font-medium text-[#a3a9b8]">Outbox refiner note:</span> This prompt governs how AI refines outreach emails generated by JD Automation. Keep instructions explicit so salutation, paragraphs, and sign-off remain structured.
          </p>
        </div>
      </div>
    </div>
  );
}
