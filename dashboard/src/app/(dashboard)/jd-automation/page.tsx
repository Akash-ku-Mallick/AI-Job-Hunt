"use client";

import React, { useState, useEffect } from "react";
import { toast } from "react-hot-toast";

import { ParseResponse, HRContact } from "./types";
import JdAnalyzeForm from "./components/JdAnalyzeForm";
import JdParsedResult from "./components/JdParsedResult";
import OutreachSuite from "./components/OutreachSuite";

import { useAnalyzeJdMutation } from "@/lib/store/api/jdAutomationApi";
import { useDeleteJobMutation } from "@/lib/store/api/jobsApi";
import { Trash2, X, AlertTriangle, Loader2 } from "lucide-react";

const POST_PARSE_REASONS = [
  { id: "tech_mismatch", label: "Tech Dealbreaker", icon: "🛠️", desc: "Requires unexpected tech (e.g. PHP/Java/C++)" },
  { id: "unrealistic_reqs", label: "Unrealistic Expectations", icon: "📈", desc: "Excessive years of exp or 3 jobs in 1" },
  { id: "relocation_mandatory", label: "Relocation / On-site", icon: "📍", desc: "Requires physical presence or relocation" },
  { id: "poor_compensation", label: "Low Salary / Budget", icon: "💰", desc: "Unacceptable salary range or unpaid" },
  { id: "shady_company", label: "Company / Culture Issue", icon: "🏢", desc: "Poor reputation or suspicious posting" },
  { id: "other_dealbreaker", label: "Other Dealbreaker", icon: "⚠️", desc: "General issue discovered after deep parsing" },
];

export default function JDAutomationAnalyzePage() {
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<ParseResponse | null>(null);
  const [selectedContact, setSelectedContact] = useState<HRContact | null>(null);
  const [analyzeJd] = useAnalyzeJdMutation();
  const [deleteJob] = useDeleteJobMutation();

  const [isDiscardModalOpen, setIsDiscardModalOpen] = useState(false);
  const [discardSubReason, setDiscardSubReason] = useState("tech_mismatch");
  const [discardNote, setDiscardNote] = useState("");
  const [isDiscarding, setIsDiscarding] = useState(false);

  const confirmDiscardJob = async () => {
    if (!result || !result.job) return;
    setIsDiscarding(true);
    const jobId = result.job._id;
    const refUrl = result.job.ReferenceURL || (result.job as any).url || "";
    try {
      await deleteJob({
        id: jobId,
        refUrl,
        reason: "rejected_post_parsing",
        subReason: discardSubReason,
        customNote: discardNote.trim() || undefined
      }).unwrap();
      toast.success("Job rejected & soft-deleted from pipeline (AI feedback recorded).");
      setResult(null);
      setSelectedContact(null);
      setIsDiscardModalOpen(false);
      setDiscardNote("");
      setDiscardSubReason("tech_mismatch");
    } catch (err: any) {
      toast.error(err?.data?.error || "Failed to discard job.");
    } finally {
      setIsDiscarding(false);
    }
  };

  // Check if a job was loaded for follow-up from the History tab or forwarded from Scraped Jobs via sessionStorage
  useEffect(() => {
    try {
      const storedFollowUp = sessionStorage.getItem("followUpJob");
      const shouldAutoAnalyze = sessionStorage.getItem("autoAnalyzeOnLoad") === "true";
      const storedText = sessionStorage.getItem("initialJdText") || "";
      const storedUrl = sessionStorage.getItem("initialJdUrl") || "";

      if (storedFollowUp) {
        const parseResp: ParseResponse = JSON.parse(storedFollowUp);
        setResult(parseResp);

        if (parseResp.extractedEmail || parseResp.extractedPhone) {
          setSelectedContact({
            firstName: "HR",
            lastName: "Recruiter",
            company_name: parseResp.job?.Company || "Company",
            proEmail: parseResp.extractedEmail,
            proPhone: parseResp.extractedPhone,
            job_title: "Hiring/Recruiting Team",
          });
        }

        sessionStorage.removeItem("followUpJob");
      }

      if (shouldAutoAnalyze && (storedText || storedUrl)) {
        sessionStorage.removeItem("autoAnalyzeOnLoad");
        handleAnalyze({ text: storedText || undefined, url: storedUrl || undefined });
      }
    } catch (e) {
      console.error("Error reading followUpJob from sessionStorage:", e);
    }
  }, []);

  const handleAnalyze = async (payload: { url?: string; text?: string }) => {
    setLoading(true);
    setResult(null);
    setSelectedContact(null);

    try {
      // Step 1: Fast-path instant extraction (< 1.5s)
      const data: ParseResponse = await analyzeJd({ ...payload, mode: 'fast' } as any).unwrap();

      if (data.success) {
        setResult(data);
        setLoading(false); // Release main UI loading spinner immediately!
        toast.success("Job detected & saved! Deep AI enrichment running in background...");

        // Auto-select initial contact if available
        if (data.matchedContacts && data.matchedContacts.length > 0) {
          setSelectedContact(data.matchedContacts[0]);
        } else if (data.extractedEmail || data.extractedPhone) {
          setSelectedContact({
            firstName: "HR",
            lastName: "Recruiter",
            company_name: data.job?.Company || "Company",
            proEmail: data.extractedEmail,
            proPhone: data.extractedPhone,
            phone: data.extractedPhone,
            job_title: "Hiring/Recruiting Team",
          });
        }

        // Step 2: Launch Progressive Background SSE Enrichment
        try {
          const enrichResp = await fetch("/api/jd-automation/enrich", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              url: payload.url,
              text: payload.text,
              referenceUrl: data.job?.ReferenceURL,
            }),
          });

          if (enrichResp.ok && enrichResp.body) {
            const reader = enrichResp.body.getReader();
            let buffer = "";

            while (true) {
              const { done, value } = await reader.read();
              if (done) break;

              buffer += new TextDecoder().decode(value);
              const lines = buffer.split("\n");
              buffer = lines.pop() || "";

              for (const line of lines) {
                if (!line.trim()) continue;
                try {
                  const ev = JSON.parse(line);
                  if (ev.status === "complete" && ev.result) {
                    setResult(ev.result);
                    toast.success("AI Enrichment & Scoring complete!");
                    if (ev.result.matchedContacts?.length > 0) {
                      setSelectedContact(ev.result.matchedContacts[0]);
                    }
                  } else if (ev.status === "progress") {
                    // Update job status indicator smoothly
                    setResult((prev) => {
                      if (!prev || !prev.job) return prev;
                      return {
                        ...prev,
                        job: { ...prev.job, Status: `Enriching: ${ev.message}` },
                      };
                    });
                  } else if (ev.status === "error") {
                    console.warn("Background enrichment report:", ev.message);
                    toast.error(ev.message || "Enrichment encountered an issue");
                    setResult((prev) => {
                      if (!prev || !prev.job) return prev;
                      return {
                        ...prev,
                        job: { ...prev.job, Status: "Pending" },
                      };
                    });
                  }
                } catch (e) {}
              }
            }
          }
        } catch (enrichErr) {
          console.warn("Background enrichment stream error:", enrichErr);
        }

      } else {
        setLoading(false);
        toast.error(data.error || "Failed to analyze job description.");
      }
    } catch (err: any) {
      setLoading(false);
      console.error(err);
      toast.error(err?.data?.error || "An error occurred during parsing.");
    }
  };

  const handleJobStatusUpdate = (newStatus: string) => {
    if (result && result.job) {
      setResult({
        ...result,
        job: {
          ...result.job,
          Status: newStatus,
        },
      });
    }
  };

  return (
    <div className="space-y-8">
      <JdAnalyzeForm onAnalyze={handleAnalyze} loading={loading} />

      {result && result.job && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          <div className="lg:col-span-5">
            <JdParsedResult 
              result={result} 
              onDiscard={() => setIsDiscardModalOpen(true)}
            />
          </div>
          <div className="lg:col-span-7">
            <OutreachSuite
              result={result}
              selectedContact={selectedContact}
              setSelectedContact={setSelectedContact}
              onJobStatusUpdate={handleJobStatusUpdate}
            />
          </div>
        </div>
      )}

      {/* Discard / Post-Parse Rejection Modal */}
      {isDiscardModalOpen && result?.job && (
        <div 
          className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-200"
          onClick={() => !isDiscarding && setIsDiscardModalOpen(false)}
        >
          <div 
            className="bg-slate-900 border border-slate-800 rounded-2xl max-w-lg w-full p-6 shadow-2xl space-y-4 text-left relative"
            onClick={e => e.stopPropagation()}
          >
            <div className="flex items-start gap-4">
              <div className="w-11 h-11 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-400 flex items-center justify-center shrink-0">
                <Trash2 size={22} />
              </div>
              <div className="flex-1 min-w-0">
                <h3 className="text-base font-bold text-slate-100 leading-snug">
                  Discard Job Post-Parsing?
                </h3>
                <p className="text-xs text-slate-400 mt-0.5 leading-relaxed">
                  Found dealbreakers after reviewing the parsed JD? Discarding will soft-delete this job and record your feedback so the AI avoids similar postings in the future.
                </p>
              </div>
              <button
                type="button"
                disabled={isDiscarding}
                onClick={() => setIsDiscardModalOpen(false)}
                className="text-slate-500 hover:text-slate-300 transition-colors p-1 rounded-lg cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            {/* Target Job Info Card */}
            <div className="bg-slate-950/80 border border-slate-800/80 rounded-xl p-3 space-y-1">
              <div className="text-sm font-semibold text-slate-200 truncate">
                {result.job.Title || (result.job as any).title || "Untitled Position"}
              </div>
              <div className="flex items-center gap-2 text-xs text-slate-400 truncate">
                <span className="truncate">{result.job.Company || (result.job as any).company || "Unknown Company"}</span>
                {result.job.Location && (
                  <>
                    <span className="text-slate-600">•</span>
                    <span className="truncate">{result.job.Location}</span>
                  </>
                )}
              </div>
            </div>

            {/* 1-Click Preset Dealbreaker Badges */}
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-300 flex items-center justify-between">
                <span>What dealbreaker did you discover?</span>
                <span className="text-[10px] text-amber-400 font-mono">AI Learning Signal</span>
              </label>
              <div className="grid grid-cols-2 gap-2">
                {POST_PARSE_REASONS.map((r) => {
                  const isSelected = discardSubReason === r.id;
                  return (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => setDiscardSubReason(r.id)}
                      className={`p-2 rounded-xl text-left border transition-all cursor-pointer ${
                        isSelected 
                          ? "bg-amber-950/60 border-amber-500/60 text-white shadow-sm shadow-amber-500/10" 
                          : "bg-slate-950/60 border-slate-800/80 text-slate-400 hover:text-slate-200 hover:border-slate-700"
                      }`}
                    >
                      <div className="flex items-center gap-1.5 text-xs font-semibold">
                        <span>{r.icon}</span>
                        <span className="truncate">{r.label}</span>
                      </div>
                      <p className="text-[10px] text-slate-500 truncate mt-0.5">{r.desc}</p>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Optional Custom Note Input */}
            <div className="space-y-1">
              <label className="text-[11px] font-medium text-slate-400 flex items-center justify-between">
                <span>Specific Dealbreaker Note</span>
                <span className="text-slate-500 text-[10px]">(Optional - parsed for AI rules)</span>
              </label>
              <input
                type="text"
                value={discardNote}
                onChange={(e) => setDiscardNote(e.target.value)}
                placeholder="e.g. Unmentioned requirement: 3+ years Scala or relocation to Chennai..."
                className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-xl text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:ring-1 focus:ring-amber-500"
              />
            </div>

            {/* Actions */}
            <div className="flex items-center justify-end gap-3 pt-2 border-t border-slate-800/60">
              <button
                type="button"
                disabled={isDiscarding}
                onClick={() => setIsDiscardModalOpen(false)}
                className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl text-xs font-semibold transition-colors disabled:opacity-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isDiscarding}
                onClick={confirmDiscardJob}
                className="px-4 py-2 bg-rose-600 hover:bg-rose-500 active:bg-rose-700 text-white rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-all shadow-lg shadow-rose-600/20 disabled:opacity-50 cursor-pointer"
              >
                {isDiscarding ? (
                  <>
                    <Loader2 size={14} className="animate-spin" />
                    Discarding...
                  </>
                ) : (
                  <>
                    <Trash2 size={14} />
                    Discard & Soft-Delete
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
