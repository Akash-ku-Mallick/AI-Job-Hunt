"use client";

import React, { useState, useEffect } from "react";
import { Link2, FileText, Loader2, ArrowRight, Info, Check } from "lucide-react";
import { toast } from "react-hot-toast";
import { useAppSelector } from "@/lib/store/hooks";

interface JdAnalyzeFormProps {
  onAnalyze: (payload: { url?: string; text?: string }) => Promise<void>;
  loading: boolean;
}

export default function JdAnalyzeForm({ onAnalyze, loading }: JdAnalyzeFormProps) {
  const { initialJdText, initialJdUrl } = useAppSelector((state) => state.jdAutomation);
  const [inputType, setInputType] = useState<"url" | "text">("url");
  const [urlInput, setUrlInput] = useState("");
  const [textInput, setTextInput] = useState("");
  
  const [progressStep, setProgressStep] = useState(0);
  const [progressMsg, setProgressMsg] = useState("");

  useEffect(() => {
    if (initialJdText) {
      setTextInput(initialJdText);
      setInputType("text");
    }
    if (initialJdUrl) {
      setUrlInput(initialJdUrl);
      if (!initialJdText) {
        setInputType("url");
      }
    }
  }, [initialJdText, initialJdUrl]);

  const steps = [
    "Scraping Job Description page content...",
    "Extracting structured details with Ollama (Llama 3.2)...",
    "Researching company product, tech stack, and recent news...",
    "Matching company against database HR contacts & evaluating CV...",
    "Building tailored outreach email & saving job..."
  ];

  useEffect(() => {
    let interval: NodeJS.Timeout;
    if (loading) {
      setProgressStep(0);
      setProgressMsg(steps[0]);
      interval = setInterval(() => {
        setProgressStep((prev) => {
          if (prev < steps.length - 1) {
            setProgressMsg(steps[prev + 1]);
            return prev + 1;
          }
          return prev;
        });
      }, 5000);
    }
    return () => clearInterval(interval);
  }, [loading]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (inputType === "url") {
      if (!urlInput.trim()) {
        toast.error("Please enter a valid JD URL");
        return;
      }
      onAnalyze({ url: urlInput.trim(), text: textInput.trim() || undefined });
    } else {
      if (!textInput.trim()) {
        toast.error("Please paste the JD text content");
        return;
      }
      onAnalyze({ text: textInput.trim(), url: urlInput.trim() || undefined });
    }
  };

  return (
    <div className="space-y-4">
      {/* Input Card Container */}
      <div className="bg-[var(--surface)] border border-[var(--border-hairline)] rounded-xl p-5 shadow-sm">
        <div className="flex gap-2 border-b border-white/[0.06] pb-3 mb-4">
          <button
            type="button"
            onClick={() => setInputType("url")}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
              inputType === "url"
                ? "bg-white/[0.08] text-white border border-white/[0.1]"
                : "text-slate-400 hover:text-slate-200 border border-transparent"
            }`}
          >
            <Link2 size={14} />
            JD web URL
          </button>
          <button
            type="button"
            onClick={() => setInputType("text")}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
              inputType === "text"
                ? "bg-white/[0.08] text-white border border-white/[0.1]"
                : "text-slate-400 hover:text-slate-200 border border-transparent"
            }`}
          >
            <FileText size={14} />
            Raw JD text
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {inputType === "url" ? (
            <div className="space-y-2">
              <label className="text-xs font-medium text-slate-300">Job description URL</label>
              <div className="flex gap-2.5">
                <div className="relative flex-1">
                  <input
                    type="url"
                    placeholder="https://www.linkedin.com/jobs/view/123456..."
                    value={urlInput}
                    onChange={(e) => setUrlInput(e.target.value)}
                    disabled={loading}
                    className="w-full bg-black/30 border border-white/[0.08] hover:border-white/[0.14] focus:border-white/20 focus:ring-1 focus:ring-white/20 rounded-lg px-3.5 py-2.5 text-xs sm:text-sm font-mono text-slate-100 placeholder:text-slate-500 transition-colors outline-none"
                  />
                </div>
                <button
                  type="submit"
                  disabled={loading}
                  className="bg-blue-600 hover:bg-blue-500 text-white font-medium px-4 rounded-lg flex items-center gap-2 text-xs sm:text-sm transition-colors disabled:opacity-50 disabled:pointer-events-none"
                >
                  {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : "Analyze URL"}
                  <ArrowRight size={14} />
                </button>
              </div>
              <p className="text-[11px] font-mono text-slate-500 flex items-center gap-1">
                <Info size={12} /> Scrapes render-blocked content dynamically via browser-act headless profiles.
              </p>
            </div>
          ) : (
            <div className="space-y-2">
              <label className="text-xs font-medium text-slate-300">Pasted JD text</label>
              <textarea
                rows={8}
                placeholder="Paste the job description, role overview, technical requirements, and email outreach addresses here..."
                value={textInput}
                onChange={(e) => setTextInput(e.target.value)}
                disabled={loading}
                className="w-full bg-black/30 border border-white/[0.08] hover:border-white/[0.14] focus:border-white/20 focus:ring-1 focus:ring-white/20 rounded-lg p-3.5 text-xs sm:text-sm font-mono text-slate-100 placeholder:text-slate-500 transition-colors outline-none resize-y"
              />
              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={loading}
                  className="bg-blue-600 hover:bg-blue-500 text-white font-medium px-4 py-2.5 rounded-lg flex items-center gap-2 text-xs sm:text-sm transition-colors disabled:opacity-50 disabled:pointer-events-none"
                >
                  {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : "Analyze JD text"}
                  <ArrowRight size={14} />
                </button>
              </div>
            </div>
          )}
        </form>
      </div>

      {/* Loading Progress State */}
      {loading && (
        <div className="bg-[var(--surface)] border border-[var(--border-hairline)] rounded-xl p-6 flex flex-col items-center justify-center space-y-4">
          <div className="relative w-8 h-8">
            <div className="absolute inset-0 rounded-full border-2 border-white/10 border-t-blue-500 animate-spin"></div>
          </div>
          <div className="text-center space-y-1.5">
            <h3 className="text-sm font-semibold text-white">Analyzing job description</h3>
            <p className="text-xs text-slate-400 font-mono bg-black/30 px-3 py-1 rounded-md border border-white/[0.08]">
              {progressMsg}
            </p>
          </div>

          <div className="flex items-center gap-2 max-w-md w-full text-xs">
            {steps.map((_, i) => (
              <React.Fragment key={i}>
                <div className={`w-5 h-5 rounded-md flex items-center justify-center border text-[10px] font-mono ${
                  progressStep > i 
                    ? "bg-white/[0.08] text-slate-300 border-white/[0.12]" 
                    : progressStep === i
                    ? "bg-blue-600 text-white border-blue-500"
                    : "bg-black/20 text-slate-600 border-white/[0.04]"
                }`}>
                  {progressStep > i ? <Check size={11} /> : i + 1}
                </div>
                {i < steps.length - 1 && (
                  <div className={`flex-1 h-px ${progressStep > i ? "bg-white/[0.15]" : "bg-white/[0.05]"}`}></div>
                )}
              </React.Fragment>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
