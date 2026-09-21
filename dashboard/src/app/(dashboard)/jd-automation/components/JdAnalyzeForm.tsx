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
    <div className="space-y-6">
      {/* Input Card Container */}
      <div className="bg-slate-900/40 backdrop-blur-md border border-slate-800/80 rounded-2xl shadow-xl p-6">
        <div className="flex gap-4 border-b border-slate-800/60 pb-4 mb-6">
          <button
            type="button"
            onClick={() => setInputType("url")}
            className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold transition-all ${
              inputType === "url"
                ? "bg-amber-600/20 text-amber-400 border border-amber-500/30"
                : "text-slate-400 hover:text-slate-200"
            }`}
          >
            <Link2 size={16} />
            JD Web URL
          </button>
          <button
            type="button"
            onClick={() => setInputType("text")}
            className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold transition-all ${
              inputType === "text"
                ? "bg-amber-600/20 text-amber-400 border border-amber-500/30"
                : "text-slate-400 hover:text-slate-200"
            }`}
          >
            <FileText size={16} />
            Raw JD Text
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-6">
          {inputType === "url" ? (
            <div className="space-y-2">
              <label className="text-sm font-semibold text-slate-300">Job Description URL</label>
              <div className="flex gap-3">
                <div className="relative flex-1">
                  <input
                    type="url"
                    placeholder="https://www.linkedin.com/jobs/view/123456..."
                    value={urlInput}
                    onChange={(e) => setUrlInput(e.target.value)}
                    disabled={loading}
                    className="w-full bg-slate-950 border border-slate-800 hover:border-slate-700 focus:border-amber-500 focus:ring-1 focus:ring-amber-500/30 rounded-xl px-4 py-3.5 text-sm text-white placeholder-slate-500 transition-all outline-none"
                  />
                </div>
                <button
                  type="submit"
                  disabled={loading}
                  className="bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-600 hover:to-amber-700 text-slate-950 font-bold px-6 rounded-xl flex items-center gap-2 transition-all active:scale-95 disabled:opacity-50 disabled:pointer-events-none shadow-lg shadow-amber-500/10"
                >
                  {loading ? <Loader2 className="w-5 h-5 animate-spin" /> : "Analyze URL"}
                  <ArrowRight size={16} />
                </button>
              </div>
              <p className="text-[11px] text-slate-500 flex items-center gap-1">
                <Info size={12} /> Scrapes render-blocked content dynamically via browser-act chrome headless profiles.
              </p>
            </div>
          ) : (
            <div className="space-y-2">
              <label className="text-sm font-semibold text-slate-300">Pasted JD Document Text</label>
              <textarea
                rows={8}
                placeholder="Paste the job description, role overview, technical requirements, and email outreach addresses here..."
                value={textInput}
                onChange={(e) => setTextInput(e.target.value)}
                disabled={loading}
                className="w-full bg-slate-950 border border-slate-800 hover:border-slate-700 focus:border-amber-500 focus:ring-1 focus:ring-amber-500/30 rounded-xl p-4 text-sm text-white placeholder-slate-500 transition-all outline-none resize-y"
              />
              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={loading}
                  className="bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-600 hover:to-amber-700 text-slate-950 font-bold px-6 py-3 rounded-xl flex items-center gap-2 transition-all active:scale-95 disabled:opacity-50 disabled:pointer-events-none shadow-lg shadow-amber-500/10"
                >
                  {loading ? <Loader2 className="w-5 h-5 animate-spin" /> : "Analyze JD Text"}
                  <ArrowRight size={16} />
                </button>
              </div>
            </div>
          )}
        </form>
      </div>

      {/* Loading Progress State */}
      {loading && (
        <div className="bg-slate-900/30 border border-slate-800 rounded-2xl p-8 flex flex-col items-center justify-center space-y-6 animate-pulse">
          <div className="relative w-16 h-16">
            <div className="absolute inset-0 rounded-full border-4 border-amber-500/20 border-t-amber-400 animate-spin"></div>
          </div>
          <div className="text-center space-y-2">
            <h3 className="text-lg font-bold text-white">Analyzing Job Description</h3>
            <p className="text-sm text-slate-400 font-mono bg-slate-950/60 px-4 py-1.5 rounded-full border border-slate-800/80">
              {progressMsg}
            </p>
          </div>

          <div className="flex items-center gap-2 max-w-lg w-full text-xs">
            {steps.map((_, i) => (
              <React.Fragment key={i}>
                <div className={`w-6 h-6 rounded-full flex items-center justify-center border font-semibold ${
                  progressStep > i 
                    ? "bg-amber-500/20 text-amber-400 border-amber-500/40" 
                    : progressStep === i
                    ? "bg-slate-800 text-white border-amber-500 animate-bounce"
                    : "bg-slate-950 text-slate-600 border-slate-900"
                }`}>
                  {progressStep > i ? <Check size={12} /> : i + 1}
                </div>
                {i < steps.length - 1 && (
                  <div className={`flex-1 h-0.5 ${progressStep > i ? "bg-amber-500/30" : "bg-slate-900"}`}></div>
                )}
              </React.Fragment>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
