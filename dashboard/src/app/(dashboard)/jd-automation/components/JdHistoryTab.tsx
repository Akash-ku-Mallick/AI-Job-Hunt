"use client";

import React, { useState, useEffect } from "react";
import { 
  History, 
  Search, 
  RefreshCw, 
  Building2, 
  MapPin, 
  Mail, 
  Phone, 
  ExternalLink, 
  Layers, 
  CheckCircle2, 
  Sparkles, 
  Clock, 
  X, 
  Send, 
  MessageSquare,
  ChevronRight,
  ShieldCheck,
  FileText
} from "lucide-react";
import { toast } from "react-hot-toast";
import { Job } from "../types";

import { useGetJdHistoryQuery } from "@/lib/store/api/jdAutomationApi";

interface JdHistoryTabProps {
  onLoadJobForFollowUp: (job: Job) => void;
}

export default function JdHistoryTab({ onLoadJobForFollowUp }: JdHistoryTabProps) {
  const { data: historyData, isFetching: loading, refetch } = useGetJdHistoryQuery();
  const historyJobs: Job[] = historyData?.jobs || [];
  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("ALL");
  const [selectedHistoryJob, setSelectedHistoryJob] = useState<Job | null>(null);

  const filteredJobs = historyJobs.filter((j) => {
    const searchLower = searchTerm.toLowerCase();
    const matchesSearch = 
      !searchTerm.trim() ||
      (j.Title && j.Title.toLowerCase().includes(searchLower)) ||
      (j.Company && j.Company.toLowerCase().includes(searchLower)) ||
      (j.Location && j.Location.toLowerCase().includes(searchLower)) ||
      (j.ContactEmail && j.ContactEmail.toLowerCase().includes(searchLower));

    const status = (j.Status || "").toUpperCase();
    const isAutoApplied = status.includes("AUTO-APPLIED") || !!j.autoApplied;
    const isOutreachSent = status.includes("OUTREACH SENT") || (j.sent_emails && j.sent_emails.length > 0);

    const matchesStatus = 
      statusFilter === "ALL" ||
      (statusFilter === "AUTO-APPLIED" && isAutoApplied) ||
      (statusFilter === "SENT" && isOutreachSent) ||
      (statusFilter === "FILTERED" && (status.includes("FILTERED") || status.includes("SCRAPED"))) ||
      (statusFilter === "PENDING" && !isOutreachSent && !isAutoApplied);

    return matchesSearch && matchesStatus;
  });

  return (
    <div className="space-y-6">
      {/* Header & Controls Bar */}
      <div className="bg-slate-900/40 backdrop-blur-md border border-slate-800/80 rounded-2xl p-6 flex flex-col md:flex-row md:items-center justify-between gap-4 shadow-xl">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/20 text-amber-400">
            <History size={22} />
          </div>
          <div>
            <h2 className="text-xl font-bold text-white tracking-tight">Analyzed JD & Outreach History</h2>
            <p className="text-xs text-slate-400">
              Review saved job descriptions, AI match reasoning, research excerpts, and sent email/WhatsApp copy for follow-ups.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {/* Search Input */}
          <div className="relative min-w-[220px]">
            <Search className="absolute left-3 top-2.5 w-4 h-4 text-slate-500" />
            <input
              type="text"
              placeholder="Search company, title, email..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full bg-slate-950 border border-slate-800 focus:border-amber-500 rounded-xl pl-9 pr-3 py-2 text-xs text-white placeholder-slate-500 outline-none transition-all"
            />
          </div>

          {/* Filter Status Switcher */}
          <div className="flex items-center bg-slate-950 rounded-xl p-1 border border-slate-800/80 text-xs overflow-x-auto">
            <button
              onClick={() => setStatusFilter("ALL")}
              className={`px-3 py-1 min-h-8 sm:min-h-0 shrink-0 rounded-lg font-semibold transition-all whitespace-nowrap ${
                statusFilter === "ALL" ? "bg-amber-500/20 text-amber-400 border border-amber-500/30" : "text-slate-400 hover:text-slate-200"
              }`}
            >
              All ({historyJobs.length})
            </button>
            <button
              onClick={() => setStatusFilter("AUTO-APPLIED")}
              className={`px-3 py-1 min-h-8 sm:min-h-0 shrink-0 rounded-lg font-semibold transition-all whitespace-nowrap ${
                statusFilter === "AUTO-APPLIED" ? "bg-emerald-500/20 text-emerald-400 border border-emerald-500/30" : "text-slate-400 hover:text-slate-200"
              }`}
            >
              Auto-Applied
            </button>
            <button
              onClick={() => setStatusFilter("SENT")}
              className={`px-3 py-1 min-h-8 sm:min-h-0 shrink-0 rounded-lg font-semibold transition-all whitespace-nowrap ${
                statusFilter === "SENT" ? "bg-emerald-500/20 text-emerald-400 border border-emerald-500/30" : "text-slate-400 hover:text-slate-200"
              }`}
            >
              Outreach Sent
            </button>
            <button
              onClick={() => setStatusFilter("FILTERED")}
              className={`px-3 py-1 min-h-8 sm:min-h-0 shrink-0 rounded-lg font-semibold transition-all whitespace-nowrap ${
                statusFilter === "FILTERED" ? "bg-indigo-500/20 text-indigo-400 border border-indigo-500/30" : "text-slate-400 hover:text-slate-200"
              }`}
            >
              Filtered
            </button>
            <button
              onClick={() => setStatusFilter("PENDING")}
              className={`px-3 py-1 min-h-8 sm:min-h-0 shrink-0 rounded-lg font-semibold transition-all whitespace-nowrap ${
                statusFilter === "PENDING" ? "bg-slate-800 text-slate-300" : "text-slate-400 hover:text-slate-200"
              }`}
            >
              Pending
            </button>
          </div>

          <button
            onClick={() => refetch()}
            className="p-2 rounded-xl bg-slate-950 border border-slate-800 text-slate-400 hover:text-white hover:border-slate-700 transition-all"
            title="Refresh History"
          >
            <RefreshCw size={16} className={loading ? "animate-spin" : ""} />
          </button>
        </div>
      </div>

      {/* History Grid List */}
      {loading ? (
        <div className="bg-slate-900/30 border border-slate-800/80 rounded-2xl p-12 flex flex-col items-center justify-center space-y-3">
          <RefreshCw className="w-8 h-8 text-amber-400 animate-spin" />
          <p className="text-xs text-slate-400 font-mono">Loading saved JD history & outreach records...</p>
        </div>
      ) : filteredJobs.length === 0 ? (
        <div className="bg-slate-900/30 border border-slate-800/80 rounded-2xl p-12 text-center space-y-3">
          <History className="w-10 h-10 text-slate-600 mx-auto" />
          <h4 className="text-sm font-bold text-slate-300">No JD History Found</h4>
          <p className="text-xs text-slate-500 max-w-sm mx-auto">
            {searchTerm ? "No job records match your search query." : "You haven't analyzed any job descriptions yet. Parse a new JD to start tracking history."}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {filteredJobs.map((job, idx) => {
            const isSent = job.Status === "Outreach Sent" || job.Status?.includes("Outreach Sent");
            const outreachCount = (job.sent_emails?.length || 0) + (job.sent_phone_outreaches?.length || 0) + (job.outreach_history?.length || 0);

            return (
              <div
                key={idx}
                onClick={() => setSelectedHistoryJob(job)}
                className="bg-slate-900/40 hover:bg-slate-900/70 border border-slate-800/80 hover:border-amber-500/40 rounded-2xl p-5 space-y-4 cursor-pointer transition-all hover:shadow-xl group flex flex-col justify-between"
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-bold font-mono px-2 py-0.5 rounded bg-slate-950 border border-slate-800 text-slate-400">
                      {job.Company}
                    </span>
                    <span className={`text-[10px] font-bold font-mono px-2.5 py-0.5 rounded-full border ${
                      job.Status?.toLowerCase().includes("auto-applied") || job.autoApplied
                        ? "bg-emerald-950/80 text-emerald-300 border-emerald-800/80"
                        : isSent
                        ? "bg-emerald-950/80 text-emerald-400 border-emerald-800/80"
                        : job.Status === "Filtered"
                        ? "bg-indigo-950/80 text-indigo-300 border-indigo-800/80"
                        : "bg-amber-950/60 text-amber-400 border-amber-800/60"
                    }`}>
                      {job.Status || "Pending"}
                    </span>
                  </div>

                  <div>
                    <h3 className="text-base font-extrabold text-white group-hover:text-amber-400 transition-colors line-clamp-1">
                      {job.Title}
                    </h3>
                    <div className="flex items-center gap-1 mt-1 text-slate-400 text-xs">
                      <MapPin size={12} className="text-slate-500" />
                      <span className="truncate">{job.Location || "Remote"}</span>
                    </div>
                  </div>

                  {/* Match score bar */}
                  <div className="space-y-1 pt-1">
                    <div className="flex justify-between text-[11px] font-mono">
                      <span className="text-slate-500">CV Match:</span>
                      <span className="font-extrabold text-amber-400">{job.Score || 0}%</span>
                    </div>
                    <div className="w-full bg-slate-950 h-1.5 rounded-full overflow-hidden border border-slate-800/80">
                      <div 
                        className="bg-gradient-to-r from-amber-500 to-emerald-500 h-full rounded-full" 
                        style={{ width: `${job.Score || 0}%` }}
                      ></div>
                    </div>
                  </div>
                </div>

                <div className="pt-3 border-t border-slate-800/60 flex items-center justify-between text-xs">
                  <span className="text-[10px] text-slate-500 flex items-center gap-1 font-mono">
                    <Clock size={11} />
                    {job.updated_at ? new Date(job.updated_at).toLocaleDateString() : "Saved"}
                  </span>

                  <span className="text-amber-400 font-bold flex items-center gap-1 text-[11px] group-hover:translate-x-0.5 transition-transform">
                    View Record Details <ChevronRight size={13} />
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* History Detail Drawer Modal */}
      {selectedHistoryJob && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-md flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-3xl w-full max-h-[90vh] overflow-y-auto p-6 space-y-6 shadow-2xl relative">
            
            {/* Header */}
            <div className="flex items-start justify-between border-b border-slate-800/80 pb-4">
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-[10px] font-bold font-mono px-2 py-0.5 rounded bg-amber-500/10 border border-amber-500/20 text-amber-400 uppercase">
                    Stored Record Detail
                  </span>
                  <span className={`text-[10px] font-bold font-mono px-2.5 py-0.5 rounded-full border ${
                    selectedHistoryJob.Status?.includes("Outreach Sent")
                      ? "bg-emerald-950/80 text-emerald-400 border-emerald-800/80"
                      : "bg-slate-950/80 text-slate-400 border-slate-800/80"
                  }`}>
                    {selectedHistoryJob.Status}
                  </span>
                </div>
                <h2 className="text-2xl font-extrabold text-white mt-1">{selectedHistoryJob.Title}</h2>
                <div className="text-sm font-semibold text-amber-400 flex items-center gap-1 mt-0.5">
                  <Building2 size={14} />
                  {selectedHistoryJob.Company}
                </div>
                {(() => {
                  const lastEmailEntry = (selectedHistoryJob.outreach_history || [])
                    .filter((e) => e.channel === "email")
                    .slice(-1)[0];
                  if (!lastEmailEntry) return null;
                  const resumeLabel = !lastEmailEntry.resume
                    ? "Not recorded"
                    : lastEmailEntry.resume.mode === "tailored"
                    ? `Tailored — ${lastEmailEntry.resume.filename || "tailored resume"}`
                    : lastEmailEntry.resume.mode === "none"
                    ? "No attachment"
                    : "Original resume";
                  return (
                    <div className="text-[11px] text-slate-400 flex items-center gap-1.5 mt-1">
                      <FileText size={12} className="text-slate-500" />
                      <span className="font-semibold text-slate-500">Resume last used:</span>
                      <span className="text-slate-300">{resumeLabel}</span>
                    </div>
                  );
                })()}
              </div>

              <button
                onClick={() => setSelectedHistoryJob(null)}
                className="p-1.5 rounded-xl bg-slate-950 border border-slate-800 text-slate-400 hover:text-white"
              >
                <X size={18} />
              </button>
            </div>

            {/* Quick Action: Reload into Outreach Suite for Follow-Up */}
            <div className="bg-amber-950/30 border border-amber-500/30 rounded-xl p-4 flex flex-col sm:flex-row items-center justify-between gap-3">
              <div>
                <h4 className="text-xs font-bold text-white flex items-center gap-1.5">
                  <Sparkles size={14} className="text-amber-400" />
                  Follow-Up Outreach Action
                </h4>
                <p className="text-[11px] text-slate-300 mt-0.5">
                  Load this stored JD directly into the Outreach Suite to draft a follow-up email or WhatsApp message.
                </p>
              </div>

              <button
                onClick={() => {
                  onLoadJobForFollowUp(selectedHistoryJob);
                  setSelectedHistoryJob(null);
                  toast.success(`Loaded ${selectedHistoryJob.Title} into Outreach Suite!`);
                }}
                className="bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-600 hover:to-amber-700 text-slate-950 font-bold px-4 py-2 rounded-xl text-xs flex items-center gap-1.5 transition-all shadow-md shrink-0"
              >
                <Send size={13} />
                Load for Follow-Up
              </button>
            </div>

            {/* CV Match & AI Reasoning */}
            <div className="bg-slate-950/60 border border-slate-800/80 rounded-xl p-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-300 flex items-center gap-1">
                  <Layers size={14} className="text-amber-400" />
                  CV Match Score & Reasoning
                </span>
                <span className="text-sm font-extrabold text-amber-400 font-mono">
                  {selectedHistoryJob.Score || 0}% Match
                </span>
              </div>
              
              {selectedHistoryJob.reasoning && (
                <p className="text-xs text-slate-300 leading-relaxed bg-slate-900/80 p-3 rounded-lg border border-slate-800/60">
                  {selectedHistoryJob.reasoning}
                </p>
              )}

              {selectedHistoryJob.prepTopics && selectedHistoryJob.prepTopics.length > 0 && (
                <div className="space-y-1.5 pt-1">
                  <span className="text-[11px] font-bold text-slate-400 block">Interview Topics to Prep:</span>
                  <div className="flex flex-wrap gap-1.5">
                    {selectedHistoryJob.prepTopics.map((topic, i) => (
                      <span key={i} className="text-[10px] font-mono px-2 py-0.5 rounded bg-slate-900 border border-slate-800 text-slate-300">
                        {topic}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Sent Outreach Messages Log (THE SENT EMAIL BODY) */}
            <div className="space-y-3">
              <h4 className="text-xs font-bold text-white uppercase tracking-wider flex items-center gap-1.5">
                <Mail size={14} className="text-emerald-400" />
                Sent Outreach History Log
              </h4>

              {selectedHistoryJob.outreach_history && selectedHistoryJob.outreach_history.length > 0 ? (
                <div className="space-y-3">
                  {selectedHistoryJob.outreach_history.map((entry, eIdx) => (
                    <div key={eIdx} className="bg-slate-950 border border-slate-800/90 rounded-xl p-4 space-y-2 text-xs">
                      <div className="flex items-center justify-between border-b border-slate-800/60 pb-2">
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-emerald-400 font-mono">
                            {entry.channel === "whatsapp" ? "WhatsApp Pitch" : "Email Sent"}
                          </span>
                          <span className="text-slate-400 font-mono">To: {entry.to}</span>
                        </div>
                        <span className="text-[10px] text-slate-500 font-mono">
                          {entry.sentAt ? new Date(entry.sentAt).toLocaleString() : ""}
                        </span>
                      </div>

                      {entry.subject && (
                        <div>
                          <span className="text-slate-500 font-semibold">Subject: </span>
                          <span className="text-white font-medium">{entry.subject}</span>
                        </div>
                      )}

                      {entry.body && (
                        <div className="bg-slate-900/90 p-3 rounded-lg border border-slate-800/80 font-mono text-[11px] text-slate-300 whitespace-pre-wrap leading-relaxed">
                          {entry.body}
                        </div>
                      )}

                      {entry.channel === "email" && (
                        <div className="flex items-center gap-1.5 text-[10px] text-slate-400 pt-1">
                          <FileText size={11} className="text-slate-500" />
                          <span className="font-semibold text-slate-500">Resume attached:</span>
                          <span className="text-slate-300">
                            {!entry.resume
                              ? "Not recorded"
                              : entry.resume.mode === "tailored"
                              ? `Tailored — ${entry.resume.filename || "tailored resume"}`
                              : entry.resume.mode === "none"
                              ? "No attachment"
                              : "Original resume"}
                          </span>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                <div className="bg-slate-950/40 p-4 rounded-xl border border-slate-800/60 text-xs text-slate-500 text-center">
                  No outreach email or message has been sent yet for this position.
                </div>
              )}
            </div>

            {/* Raw JD Text Preview */}
            {selectedHistoryJob.Description && (
              <div className="space-y-2 pt-2 border-t border-slate-800/60">
                <span className="text-xs font-bold text-slate-400 flex items-center gap-1">
                  <FileText size={13} />
                  Raw Job Description Text
                </span>
                <div className="bg-slate-950 p-4 rounded-xl border border-slate-800 text-xs font-mono text-slate-400 max-h-48 overflow-y-auto leading-relaxed whitespace-pre-wrap">
                  {selectedHistoryJob.Description}
                </div>
              </div>
            )}

          </div>
        </div>
      )}
    </div>
  );
}
