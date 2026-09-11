"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Sparkles, Link as LinkIcon, Plus, Trash2, FileText, Send, UserCheck } from "lucide-react";
import { useAnalyzeReferralMutation } from "@/lib/store/api/referralApi";
import ReferralProgressStream from "./ReferralProgressStream";
import toast from "react-hot-toast";

export default function ReferralInputForm() {
  const router = useRouter();
  const [jdText, setJdText] = useState("");
  const [jdUrl, setJdUrl] = useState("");
  const [inputType, setInputType] = useState<"text" | "url">("text");
  const [refereeUrls, setRefereeUrls] = useState<string[]>([""]);
  const [customPrompt, setCustomPrompt] = useState("");
  const [isAnalyzing, setIsAnalyzing] = useState(false);

  const [analyzeReferral, { isLoading }] = useAnalyzeReferralMutation();

  const handleAddRefereeUrl = () => {
    setRefereeUrls((prev) => [...prev, ""]);
  };

  const handleRemoveRefereeUrl = (index: number) => {
    setRefereeUrls((prev) => prev.filter((_, i) => i !== index));
  };

  const handleUrlChange = (index: number, value: string) => {
    setRefereeUrls((prev) => {
      const next = [...prev];
      next[index] = value;
      return next;
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (inputType === "text" && !jdText.trim()) {
      toast.error("Please enter job description text.");
      return;
    }
    if (inputType === "url" && !jdUrl.trim()) {
      toast.error("Please enter a valid job post URL.");
      return;
    }

    const validRefereeUrls = refereeUrls.map((u) => u.trim()).filter(Boolean);

    try {
      setIsAnalyzing(true);
      const payload = {
        jdText: inputType === "text" ? jdText : undefined,
        jdUrl: inputType === "url" ? jdUrl : undefined,
        refereeUrls: validRefereeUrls,
        customPrompt: customPrompt.trim() || undefined,
      };

      const res = await analyzeReferral(payload).unwrap();
      if (res.success && res.id) {
        toast.success("Referral analysis complete!");
        router.push(`/referral-program/${res.id}`);
      } else {
        toast.error("Failed to generate referral record.");
      }
    } catch (err: any) {
      toast.error(err?.data?.error || err?.message || "Analysis failed.");
    } finally {
      setIsAnalyzing(false);
    }
  };

  if (isAnalyzing || isLoading) {
    return <ReferralProgressStream />;
  }

  return (
    <form onSubmit={handleSubmit} className="bg-slate-900/80 border border-slate-800 rounded-2xl p-6 shadow-xl space-y-6">
      <div className="flex items-center justify-between border-b border-slate-800 pb-4">
        <h2 className="text-lg font-bold text-white flex items-center gap-2">
          <UserCheck className="w-5 h-5 text-teal-400" />
          <span>Step 1: Input Job & Referee Profile</span>
        </h2>
        <div className="flex items-center gap-1 bg-slate-950 p-1 rounded-lg border border-slate-800 text-xs">
          <button
            type="button"
            onClick={() => setInputType("text")}
            className={`px-3 py-1.5 rounded-md font-semibold transition-all cursor-pointer ${
              inputType === "text" ? "bg-teal-600 text-white" : "text-slate-400 hover:text-slate-200"
            }`}
          >
            Raw JD Text
          </button>
          <button
            type="button"
            onClick={() => setInputType("url")}
            className={`px-3 py-1.5 rounded-md font-semibold transition-all cursor-pointer ${
              inputType === "url" ? "bg-teal-600 text-white" : "text-slate-400 hover:text-slate-200"
            }`}
          >
            Job URL
          </button>
        </div>
      </div>

      {/* JD Input */}
      <div>
        <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-2">
          Job Description ({inputType === "text" ? "Text" : "URL"})
        </label>
        {inputType === "text" ? (
          <textarea
            value={jdText}
            onChange={(e) => setJdText(e.target.value)}
            rows={5}
            placeholder="Paste Job Description content here..."
            className="w-full bg-slate-950 border border-slate-800 rounded-xl p-3.5 text-sm text-slate-200 focus:outline-none focus:border-teal-500/80 focus:ring-1 focus:ring-teal-500/80 transition-all placeholder:text-slate-600"
          />
        ) : (
          <div className="relative">
            <LinkIcon className="absolute left-3.5 top-3.5 w-4 h-4 text-slate-500" />
            <input
              type="url"
              value={jdUrl}
              onChange={(e) => setJdUrl(e.target.value)}
              placeholder="https://linkedin.com/jobs/view/... or careers page link"
              className="w-full bg-slate-950 border border-slate-800 rounded-xl pl-10 pr-4 py-3 text-sm text-slate-200 focus:outline-none focus:border-teal-500/80 transition-all placeholder:text-slate-600"
            />
          </div>
        )}
      </div>

      {/* Referee LinkedIn URLs */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <label className="text-xs font-semibold text-slate-300 uppercase tracking-wider">
            Referee LinkedIn Profile URLs
          </label>
          <button
            type="button"
            onClick={handleAddRefereeUrl}
            className="flex items-center gap-1.5 text-xs text-teal-400 hover:text-teal-300 font-semibold cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Referee URL</span>
          </button>
        </div>

        {refereeUrls.map((url, index) => (
          <div key={index} className="flex items-center gap-2">
            <input
              type="url"
              value={url}
              onChange={(e) => handleUrlChange(index, e.target.value)}
              placeholder="https://www.linkedin.com/in/referee-profile"
              className="flex-1 bg-slate-950 border border-slate-800 rounded-xl px-4 py-2.5 text-sm text-slate-200 focus:outline-none focus:border-teal-500/80 transition-all placeholder:text-slate-600"
            />
            {refereeUrls.length > 1 && (
              <button
                type="button"
                onClick={() => handleRemoveRefereeUrl(index)}
                className="p-2 text-rose-400 hover:text-rose-300 hover:bg-rose-950/40 rounded-lg transition-colors cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            )}
          </div>
        ))}
      </div>

      {/* Custom Prompt Instructions */}
      <div>
        <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-2">
          Custom Referral Prompt (Optional)
        </label>
        <input
          type="text"
          value={customPrompt}
          onChange={(e) => setCustomPrompt(e.target.value)}
          placeholder="e.g. Highlight React & Node.js experience, request informal connection..."
          className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-2.5 text-sm text-slate-200 focus:outline-none focus:border-teal-500/80 transition-all placeholder:text-slate-600"
        />
      </div>

      {/* Submit CTA */}
      <button
        type="submit"
        disabled={isLoading}
        className="w-full py-3.5 px-6 rounded-xl bg-gradient-to-r from-teal-600 to-emerald-600 text-white font-bold text-sm shadow-lg shadow-teal-600/30 hover:brightness-110 active:scale-[0.99] transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
      >
        <Sparkles className="w-4 h-4" />
        <span>Proceed with Scraping & Analysis</span>
        <Send className="w-4 h-4" />
      </button>
    </form>
  );
}
