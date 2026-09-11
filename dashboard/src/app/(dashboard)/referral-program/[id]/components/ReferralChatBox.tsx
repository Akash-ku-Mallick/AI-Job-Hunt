"use client";

import { useState } from "react";
import { MessageSquare, Sparkles, Send, CornerDownRight, Edit3, Copy, Check } from "lucide-react";
import { ReferralRecord, useRefineReferralPromptMutation } from "@/lib/store/api/referralApi";
import toast from "react-hot-toast";

interface ReferralChatBoxProps {
  referral: ReferralRecord;
  refetch: () => void;
}

export default function ReferralChatBox({ referral, refetch }: ReferralChatBoxProps) {
  const [promptText, setPromptText] = useState("");
  const [copied, setCopied] = useState(false);

  const [refinePrompt, { isLoading }] = useRefineReferralPromptMutation();

  const suggestedPrompts = referral.suggestedPrompts || [
    "Make the feedback more concise",
    "Use a more professional recommendation",
    "Highlight full-stack React & Node expertise"
  ];

  const handleSendPrompt = async (textToSend?: string) => {
    const text = textToSend || promptText;
    if (!text.trim()) return;

    try {
      setPromptText("");
      const res = await refinePrompt({ id: referral._id, prompt: text.trim() }).unwrap();
      if (res.success) {
        toast.success("Pitch refined successfully!");
        refetch();
      }
    } catch (err: any) {
      toast.error(err?.data?.error || err?.message || "Failed to refine pitch.");
    }
  };

  const handleCopyPitch = () => {
    navigator.clipboard.writeText(referral.currentPitch);
    setCopied(true);
    toast.success("Referral message copied!");
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-5 shadow-2xl flex flex-col h-[650px]">
      {/* Header Actions */}
      <div className="flex items-center justify-between border-b border-slate-800 pb-3 mb-4">
        <div className="flex items-center gap-2">
          <MessageSquare className="w-4 h-4 text-teal-400" />
          <h2 className="text-sm font-bold text-white uppercase tracking-wider">
            Interactive Pitch & Follow-Up AI Chat
          </h2>
        </div>
        <button
          onClick={handleCopyPitch}
          className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 transition-colors flex items-center gap-1.5 text-xs font-semibold cursor-pointer"
          title="Copy current pitch"
        >
          {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
          <span>{copied ? "Copied" : "Copy"}</span>
        </button>
      </div>

      {/* Chat Messages Stream */}
      <div className="flex-1 overflow-y-auto space-y-4 pr-2 font-sans">
        {referral.chatHistory?.map((msg, index) => (
          <div
            key={index}
            className={`flex flex-col ${
              msg.role === "user" ? "items-end" : "items-start"
            }`}
          >
            <div
              className={`max-w-[88%] p-3.5 rounded-2xl text-xs leading-relaxed ${
                msg.role === "user"
                  ? "bg-teal-600 text-white rounded-br-none"
                  : "bg-slate-950 border border-slate-800 text-slate-200 rounded-bl-none shadow-md"
              }`}
            >
              {msg.content}
            </div>
            <span className="text-[10px] text-slate-500 font-mono mt-1 px-1">
              {new Date(msg.timestamp).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
            </span>
          </div>
        ))}

        {isLoading && (
          <div className="flex items-center gap-2 p-3 bg-slate-950 rounded-2xl border border-slate-800 text-xs text-slate-400 animate-pulse w-fit">
            <Sparkles className="w-4 h-4 text-teal-400 animate-spin" />
            <span>Refining pitch with Ollama LLM...</span>
          </div>
        )}
      </div>

      {/* Suggestion Prompt Pills (Matching requested UI screenshot) */}
      <div className="pt-3 pb-2 border-t border-slate-800/80 space-y-2">
        <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider flex items-center gap-1">
          <CornerDownRight className="w-3 h-3 text-teal-400" />
          <span>Quick Prompt Refinements:</span>
        </span>
        <div className="flex flex-wrap gap-2">
          {suggestedPrompts.map((suggestion, idx) => (
            <button
              key={idx}
              disabled={isLoading}
              onClick={() => handleSendPrompt(suggestion)}
              className="text-xs bg-slate-950 hover:bg-slate-800 border border-slate-800 hover:border-teal-500/50 text-slate-300 hover:text-white px-3 py-1.5 rounded-xl transition-all cursor-pointer flex items-center gap-1.5 text-left disabled:opacity-50"
            >
              <CornerDownRight className="w-3 h-3 text-teal-400 flex-shrink-0" />
              <span className="line-clamp-1">{suggestion}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Input Box */}
      <div className="pt-2">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleSendPrompt();
          }}
          className="relative flex items-center"
        >
          <input
            type="text"
            value={promptText}
            onChange={(e) => setPromptText(e.target.value)}
            disabled={isLoading}
            placeholder="Ask anything or request pitch adjustments..."
            className="w-full bg-slate-950 border border-slate-800 rounded-xl pl-4 pr-24 py-3 text-xs text-slate-200 focus:outline-none focus:border-teal-500/80 transition-all placeholder:text-slate-600"
          />
          <div className="absolute right-2 flex items-center gap-1">
            <button
              type="submit"
              disabled={isLoading || !promptText.trim()}
              className="p-2 rounded-lg bg-teal-600 hover:bg-teal-500 text-white transition-all disabled:opacity-40 cursor-pointer"
              title="Send prompt"
            >
              <Send className="w-3.5 h-3.5" />
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
