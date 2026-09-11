"use client";

import { useGetReferralStreamQuery } from "@/lib/store/api/referralApi";
import { Sparkles, CheckCircle2, Loader2, Search, ShieldCheck } from "lucide-react";

export default function ReferralProgressStream() {
  const { data } = useGetReferralStreamQuery();

  const currentStep = data?.step || 1;
  const currentLabel = data?.label || "Initiating analysis engine...";
  const progress = data?.progress || 15;

  const stepsList = [
    { num: 1, label: "JD Evaluation & Candidate Match" },
    { num: 2, label: "Referee Profile & Post Scraping (browser-act)" },
    { num: 3, label: "Organization Referral Flow Research" },
    { num: 4, label: "Ollama LLM Referral Pitch Synthesis" },
  ];

  return (
    <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-8 shadow-2xl space-y-6 text-center">
      <div className="mx-auto w-14 h-14 rounded-2xl bg-teal-500/10 border border-teal-500/30 flex items-center justify-center text-teal-400 animate-pulse">
        <Sparkles className="w-7 h-7" />
      </div>

      <div className="space-y-2">
        <h3 className="text-xl font-bold text-white tracking-tight">
          Analyzing Job Description & Referee Insights
        </h3>
        <p className="text-sm text-slate-400 font-mono flex items-center justify-center gap-2">
          <Loader2 className="w-4 h-4 animate-spin text-teal-400" />
          <span>{currentLabel}</span>
        </p>
      </div>

      {/* Progress Bar */}
      <div className="w-full bg-slate-950 rounded-full h-3 p-0.5 border border-slate-800">
        <div
          className="bg-gradient-to-r from-teal-500 to-emerald-400 h-full rounded-full transition-all duration-500"
          style={{ width: `${progress}%` }}
        />
      </div>

      {/* Stepper Grid */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-3 pt-4 text-left">
        {stepsList.map((step) => {
          const isDone = step.num < currentStep;
          const isCurrent = step.num === currentStep;

          return (
            <div
              key={step.num}
              className={`p-3.5 rounded-xl border transition-all ${
                isDone
                  ? "bg-teal-950/40 border-teal-800/80 text-teal-300"
                  : isCurrent
                  ? "bg-slate-800 border-teal-500/60 text-white shadow-lg"
                  : "bg-slate-950/60 border-slate-800 text-slate-500"
              }`}
            >
              <div className="flex items-center gap-2 mb-1">
                {isDone ? (
                  <CheckCircle2 className="w-4 h-4 text-teal-400 flex-shrink-0" />
                ) : isCurrent ? (
                  <Loader2 className="w-4 h-4 text-teal-400 animate-spin flex-shrink-0" />
                ) : (
                  <div className="w-4 h-4 rounded-full border border-slate-700 text-[10px] flex items-center justify-center flex-shrink-0">
                    {step.num}
                  </div>
                )}
                <span className="text-xs font-bold font-mono">Step {step.num}</span>
              </div>
              <p className="text-[11px] leading-tight line-clamp-2">{step.label}</p>
            </div>
          );
        })}
      </div>
    </div>
  );
}
