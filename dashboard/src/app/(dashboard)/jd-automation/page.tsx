"use client";

import React, { useState } from "react";
import { Sparkles, FileSearch, History } from "lucide-react";
import { toast, Toaster } from "react-hot-toast";

import { ParseResponse, HRContact, Job } from "./types";
import JdAnalyzeForm from "./components/JdAnalyzeForm";
import JdParsedResult from "./components/JdParsedResult";
import OutreachSuite from "./components/OutreachSuite";
import JdHistoryTab from "./components/JdHistoryTab";

export default function JDAutomationPage() {
  const [topTab, setTopTab] = useState<"analyze" | "history">("analyze");
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<ParseResponse | null>(null);
  const [selectedContact, setSelectedContact] = useState<HRContact | null>(null);

  const handleAnalyze = async (payload: { url?: string; text?: string }) => {
    setLoading(true);
    setResult(null);
    setSelectedContact(null);

    try {
      const res = await fetch("/api/jd-automation", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });

      const data: ParseResponse = await res.json();

      if (res.ok && data.success) {
        setResult(data);
        toast.success("Job description successfully analyzed and saved!");

        // Auto-select contact if matches exist
        if (data.matchedContacts && data.matchedContacts.length > 0) {
          const firstContact = data.matchedContacts[0];
          setSelectedContact(firstContact);
        } else if (data.extractedEmail || data.extractedPhone) {
          const pseudoContact = {
            firstName: "HR",
            lastName: "Recruiter",
            company_name: data.job?.Company || "Company",
            proEmail: data.extractedEmail,
            proPhone: data.extractedPhone,
            phone: data.extractedPhone,
            job_title: "Hiring/Recruiting Team"
          };
          setSelectedContact(pseudoContact);
        }
      } else {
        toast.error(data.error || "Failed to analyze job description.");
      }
    } catch (err: any) {
      console.error(err);
      toast.error("An error occurred during parsing.");
    } finally {
      setLoading(false);
    }
  };

  const handleLoadJobForFollowUp = (job: Job) => {
    // Construct a ParseResponse state from the stored job record
    const parseResp: ParseResponse = {
      success: true,
      job,
      cvEvaluated: job.cvEvaluated,
      score: job.Score,
      reasoning: job.reasoning,
      acceptanceChance: job.acceptanceChance,
      prepTopics: job.prepTopics,
      companyDetail: job.companyDetail,
      companyResearch: job.companyResearch,
      emailDraft: job.emailDraft || {
        subject: `Follow-up: Application for ${job.Title} - Akash Kumar Mallick`,
        body: `Hi ${job.Company} Recruiting Team,\n\nI wanted to follow up on my recent outreach regarding the ${job.Title} role at ${job.Company}.\n\nI remain very enthusiastic about your team's work and would welcome a brief conversation.\n\nBest regards,\nAkash Kumar Mallick`
      },
      whatsappDraft: job.whatsappDraft || `Hi team, following up on the ${job.Title} role at ${job.Company}!`,
      extractedEmail: job.ContactEmail,
      extractedPhone: job.ContactPhone
    };

    setResult(parseResp);

    if (job.ContactEmail || job.ContactPhone) {
      setSelectedContact({
        firstName: "HR",
        lastName: "Recruiter",
        company_name: job.Company,
        proEmail: job.ContactEmail,
        proPhone: job.ContactPhone,
        job_title: "Hiring/Recruiting Team"
      });
    }

    setTopTab("analyze");
  };

  const handleJobStatusUpdate = (newStatus: string) => {
    if (result && result.job) {
      setResult({
        ...result,
        job: {
          ...result.job,
          Status: newStatus
        }
      });
    }
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 p-4 sm:p-6 lg:p-8 font-sans antialiased bg-[radial-gradient(ellipse_at_top,_var(--tw-gradient-stops))] from-slate-900 via-slate-950 to-slate-950">
      <Toaster position="top-right" reverseOrder={false} />
      <div className="max-w-7xl mx-auto space-y-8">
        
        {/* Page Header & Navigation Tabs */}
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 border-b border-slate-800/60 pb-6">
          <div>
            <div className="flex items-center gap-2.5">
              <div className="p-2 rounded-xl bg-amber-500/10 border border-amber-500/20 text-amber-400">
                <Sparkles className="w-6 h-6" />
              </div>
              <h1 className="text-3xl font-extrabold tracking-tight text-white sm:text-4xl bg-gradient-to-r from-white via-slate-200 to-amber-400 bg-clip-text text-transparent">
                JD to Apply Automation
              </h1>
            </div>
            <p className="mt-2 text-sm sm:text-base text-slate-400 max-w-2xl">
              Parse job descriptions, score CV matches, research target companies, draft outreach pitches, and maintain complete sent history for follow-ups.
            </p>
          </div>

          {/* Top Tab Bar Switcher */}
          <div className="flex items-center bg-slate-900/60 p-1.5 rounded-2xl border border-slate-800/80 shrink-0">
            <button
              onClick={() => setTopTab("analyze")}
              className={`flex items-center gap-2 px-5 py-2.5 rounded-xl text-xs font-extrabold transition-all ${
                topTab === "analyze"
                  ? "bg-amber-500/20 text-amber-400 border border-amber-500/40 shadow-lg shadow-amber-500/10"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              <FileSearch size={15} />
              Analyze & Outreach
            </button>
            <button
              onClick={() => setTopTab("history")}
              className={`flex items-center gap-2 px-5 py-2.5 rounded-xl text-xs font-extrabold transition-all ${
                topTab === "history"
                  ? "bg-amber-500/20 text-amber-400 border border-amber-500/40 shadow-lg shadow-amber-500/10"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              <History size={15} />
              History & Follow-Up
            </button>
          </div>
        </div>

        {/* TAB 1: ANALYZE & OUTREACH */}
        {topTab === "analyze" && (
          <div className="space-y-8">
            <JdAnalyzeForm onAnalyze={handleAnalyze} loading={loading} />

            {result && result.job && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
                <div className="lg:col-span-5">
                  <JdParsedResult result={result} />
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
          </div>
        )}

        {/* TAB 2: HISTORY & FOLLOW-UP */}
        {topTab === "history" && (
          <JdHistoryTab onLoadJobForFollowUp={handleLoadJobForFollowUp} />
        )}

      </div>
    </div>
  );
}
