"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { Send, FileText, CheckCircle, RefreshCw, Building2, Tag, ExternalLink, Sparkles } from "lucide-react";
import toast from "react-hot-toast";
import { Pagination } from "@/components/Pagination";

export interface Job {
  title: string;
  company: string;
  location: string;
  contactEmail: string;
  description: string;
  folderName: string;
  coverLetterText: string;
  ReferenceURL: string;
  Status?: string;
  Score?: number;
  Error?: string;
  sent_emails?: string[];
}

interface JobClientProps {
  initialJobs: Job[];
}

export default function JobClient({ initialJobs }: JobClientProps) {
  const [jobs, setJobs] = useState<Job[]>(initialJobs);
  const [selectedJob, setSelectedJob] = useState<Job | null>(null);
  const [emailBody, setEmailBody] = useState("");
  const [recipientEmail, setRecipientEmail] = useState("");
  const [emailCc, setEmailCc] = useState("");
  const [emailBcc, setEmailBcc] = useState("");
  const [isSending, setIsSending] = useState(false);
  const [rerunningUrl, setRerunningUrl] = useState<string | null>(null);

  // Pagination State (Default 20 items per page as requested)
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);

  const router = useRouter();

  const handleRerunJob = async (job: Job, e: React.MouseEvent) => {
    e.stopPropagation();
    const url = job.ReferenceURL || job.title;
    setRerunningUrl(url);
    toast.loading(`Triggering targeted rerun for ${job.title}...`, { id: "rerun-toast" });
    try {
      const res = await fetch("/api/pipeline/rerun-job", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ referenceUrl: url })
      });
      if (!res.ok) throw new Error("Rerun request failed");
      toast.success(`Pipeline rerun started for ${job.title}`, { id: "rerun-toast" });
      setTimeout(() => router.refresh(), 2000);
    } catch (err) {
      toast.error(`Rerun error: ${err instanceof Error ? err.message : String(err)}`, { id: "rerun-toast" });
    } finally {
      setRerunningUrl(null);
    }
  };

  useEffect(() => {
    setJobs(initialJobs);
  }, [initialJobs]);

  const totalJobs = jobs.length;
  const totalPages = Math.ceil(totalJobs / pageSize) || 1;
  const startIndex = (currentPage - 1) * pageSize;
  const paginatedJobs = jobs.slice(startIndex, startIndex + pageSize);

  const handleSelectJob = (job: Job) => {
    setSelectedJob(job);
    setEmailBody(job.coverLetterText || "Template not generated yet. Run the Python pipeline first!");
    setRecipientEmail(job.contactEmail || "");
    setEmailCc("");
    setEmailBcc("");
  };

  const handleSendEmail = async () => {
    if (!selectedJob) return;
    const cleanEmail = recipientEmail.trim().toLowerCase();
    setIsSending(true);
    try {
      const response = await fetch("/api/email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          jobTitle: selectedJob.title,
          company: selectedJob.company,
          contactEmail: recipientEmail.trim(),
          cc: emailCc.trim(),
          bcc: emailBcc.trim(),
          emailBody,
          folderName: selectedJob.folderName,
          referenceUrl: selectedJob.ReferenceURL
        })
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Failed to send email");
      }

      // Update Google Sheet
      await fetch("/api/sheet", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          jobTitle: selectedJob.title,
          company: selectedJob.company,
          status: "Emailed Manager"
        })
      });

      // Local state update for immediate UI feedback
      const updatedSent = Array.from(new Set([...(selectedJob.sent_emails || []), cleanEmail]));
      setSelectedJob({ ...selectedJob, sent_emails: updatedSent, Status: "Outreach Sent" });
      setJobs(jobs.map(j => (j.ReferenceURL === selectedJob.ReferenceURL || (j.title === selectedJob.title && j.company === selectedJob.company)) ? { ...j, sent_emails: updatedSent, Status: "Outreach Sent" } : j));

      toast.success("Application sent successfully!");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setIsSending(false);
    }
  };

  return (
    <div className="space-y-6">
      
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-xl font-bold text-white flex items-center gap-2">
            <FileText className="w-5 h-5 text-indigo-400" />
            Generated Applications ({totalJobs})
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">Select any job posting to review AI-generated cover letters & dispatch emails.</p>
        </div>
        <button 
          onClick={() => router.refresh()} 
          className="px-3 py-1.5 rounded-full bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-semibold flex items-center gap-1.5 transition-colors" 
          title="Refresh List"
        >
          <RefreshCw className="w-3.5 h-3.5 text-indigo-400" />
          Refresh List
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        
        {/* Left: Job List (Paginated) */}
        <div className="col-span-1 bg-slate-900/80 border border-slate-800/80 rounded-3xl p-5 shadow-xl flex flex-col justify-between">
          <div className="space-y-3 max-h-[650px] overflow-y-auto pr-1">
            {paginatedJobs.map((job, idx) => {
              const isSelected = selectedJob?.title === job.title && selectedJob?.company === job.company;
              const hasCoverLetter = !!job.coverLetterText;
              const hasEmail = !!job.contactEmail;

              return (
                <div
                  key={idx}
                  onClick={() => handleSelectJob(job)}
                  className={`p-4 rounded-2xl cursor-pointer transition-all border relative overflow-hidden group ${
                    isSelected 
                      ? "bg-indigo-950/90 border-indigo-500 ring-2 ring-indigo-500/30 shadow-xl" 
                      : "bg-slate-950/60 hover:bg-slate-800/80 border-slate-800/80 hover:border-slate-700"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="font-bold text-white text-sm leading-snug group-hover:text-indigo-300 transition-colors">
                      {job.title}
                    </h3>
                  </div>

                  <p className="text-xs text-slate-400 flex items-center gap-1.5 mt-1">
                    <Building2 size={12} className="text-slate-500" />
                    {job.company}
                  </p>

                  {/* Job Status & Tags */}
                  <div className="flex flex-wrap items-center gap-1.5 mt-2.5">
                    {job.Status === "Outreach Sent" || (job.sent_emails && job.sent_emails.length > 0) ? (
                      <span className="px-2 py-0.5 rounded-full text-[9px] font-mono font-bold bg-emerald-950 text-emerald-300 border border-emerald-800 inline-flex items-center gap-1">
                        <CheckCircle size={8} />
                        OUTREACH SENT
                      </span>
                    ) : job.Status === "Completed" ? (
                      <span className="px-2 py-0.5 rounded-full text-[9px] font-mono font-bold bg-emerald-950 text-emerald-300 border border-emerald-800 inline-flex items-center gap-1">
                        <CheckCircle size={8} />
                        COMPLETED {job.Score ? `(${job.Score}%)` : ''}
                      </span>
                    ) : job.Status === "Processing" ? (
                      <span className="px-2 py-0.5 rounded-full text-[9px] font-mono font-bold bg-indigo-950 text-indigo-300 border border-indigo-800 inline-flex items-center gap-1 animate-pulse">
                        <RefreshCw size={8} className="animate-spin" />
                        PROCESSING
                      </span>
                    ) : job.Status === "Failed" ? (
                      <span className="px-2 py-0.5 rounded-full text-[9px] font-mono font-bold bg-rose-950 text-rose-300 border border-rose-800 inline-flex items-center gap-1" title={job.Error || "Processing failed"}>
                        <Tag size={8} />
                        FAILED
                      </span>
                    ) : (
                      <span className="px-2 py-0.5 rounded-full text-[9px] font-mono font-bold bg-amber-950 text-amber-300 border border-amber-800 inline-flex items-center gap-1">
                        <Tag size={8} />
                        PENDING
                      </span>
                    )}

                    {hasEmail && (
                      <span className="px-2 py-0.5 rounded-full text-[9px] font-mono font-bold bg-indigo-950 text-indigo-300 border border-indigo-800 inline-flex items-center gap-1 truncate">
                        <CheckCircle size={8} />
                        {job.contactEmail}
                      </span>
                    )}

                    <button
                      onClick={(e) => handleRerunJob(job, e)}
                      disabled={rerunningUrl === (job.ReferenceURL || job.title)}
                      className="ml-auto px-2 py-0.5 rounded-full bg-slate-800 hover:bg-slate-700 active:scale-95 text-indigo-300 border border-slate-700 text-[10px] font-semibold flex items-center gap-1 transition-all"
                      title="Force Rerun Pipeline for this Job"
                    >
                      <RefreshCw className={`w-3 h-3 ${rerunningUrl === (job.ReferenceURL || job.title) ? "animate-spin text-indigo-400" : ""}`} />
                      Rerun
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Pagination Controls */}
          <div className="mt-4 pt-3 border-t border-slate-800">
            <Pagination
              currentPage={currentPage}
              totalPages={totalPages}
              totalItems={totalJobs}
              pageSize={pageSize}
              onPageChange={(p) => setCurrentPage(p)}
              onPageSizeChange={(sz) => {
                setPageSize(sz);
                setCurrentPage(1);
              }}
            />
          </div>
        </div>

        {/* Right: Material Template Editor */}
        <div className="col-span-2 bg-slate-900/80 border border-slate-800/80 rounded-3xl p-6 shadow-xl flex flex-col justify-between">
          {selectedJob ? (
            <div className="flex flex-col h-full space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-800 pb-4">
                <div>
                  <h3 className="text-xl font-bold text-white flex items-center gap-2">
                    Apply to {selectedJob.company}
                  </h3>
                  <p className="text-xs text-slate-400 mt-0.5">Role: <span className="text-indigo-300 font-semibold">{selectedJob.title}</span></p>
                </div>

                {selectedJob.ReferenceURL && (
                  <a 
                    href={selectedJob.ReferenceURL} 
                    target="_blank" 
                    rel="noopener noreferrer"
                    className="px-3.5 py-1.5 bg-indigo-600 hover:bg-indigo-500 text-white rounded-full text-xs font-semibold inline-flex items-center gap-1.5 shadow-md shadow-indigo-600/30 transition-all active:scale-95"
                  >
                    View Job Posting
                    <ExternalLink size={12} />
                  </a>
                )}
              </div>

              <div className="flex-1 flex flex-col gap-4">
                <label className="text-xs font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                  <Sparkles size={14} className="text-indigo-400" />
                  AI Generated Cover Letter & Outreach
                </label>
                <textarea
                  className="flex-1 w-full p-4 bg-slate-950 border border-slate-800 rounded-2xl text-slate-100 text-sm font-sans leading-relaxed focus:ring-2 focus:ring-indigo-500 focus:outline-none min-h-[350px] shadow-inner"
                  value={emailBody}
                  onChange={(e) => setEmailBody(e.target.value)}
                />

                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-bold uppercase tracking-wider text-slate-400">Outreach Email Recipients</label>
                    {selectedJob.sent_emails && selectedJob.sent_emails.length > 0 && (
                      <span className="text-[10px] text-emerald-400 font-mono">
                        {selectedJob.sent_emails.length} contact(s) emailed
                      </span>
                    )}
                  </div>
                  
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <div className="space-y-1">
                      <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wide">To (Recipient)</label>
                      <input
                        type="email"
                        value={recipientEmail}
                        onChange={(e) => setRecipientEmail(e.target.value)}
                        placeholder="hr@company.com"
                        className={`w-full p-2.5 bg-slate-950 border rounded-xl text-slate-100 text-xs focus:ring-2 focus:ring-indigo-500 focus:outline-none shadow-inner ${
                          selectedJob.sent_emails?.includes(recipientEmail.trim().toLowerCase()) 
                            ? 'border-amber-500/80 text-amber-200' 
                            : 'border-slate-800'
                        }`}
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wide">CC (Optional)</label>
                      <input
                        type="text"
                        value={emailCc}
                        onChange={(e) => setEmailCc(e.target.value)}
                        placeholder="cc@company.com"
                        className="w-full p-2.5 bg-slate-950 border border-slate-800 rounded-xl text-slate-100 text-xs focus:ring-2 focus:ring-indigo-500 focus:outline-none shadow-inner"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wide">BCC (Optional)</label>
                      <input
                        type="text"
                        value={emailBcc}
                        onChange={(e) => setEmailBcc(e.target.value)}
                        placeholder="bcc@company.com"
                        className="w-full p-2.5 bg-slate-950 border border-slate-800 rounded-xl text-slate-100 text-xs focus:ring-2 focus:ring-indigo-500 focus:outline-none shadow-inner"
                      />
                    </div>
                  </div>

                  {!recipientEmail && (
                    <p className="text-amber-400 text-xs mt-1">Provide a verified HR email to send the outreach email.</p>
                  )}

                  {recipientEmail && selectedJob.sent_emails?.includes(recipientEmail.trim().toLowerCase()) && (
                    <p className="text-amber-400 text-xs mt-1 font-medium flex items-center gap-1">
                      ⚠️ Email already sent to <span className="font-mono underline">{recipientEmail}</span> for this position. Type a different email address to reach another contact.
                    </p>
                  )}

                  {selectedJob.sent_emails && selectedJob.sent_emails.length > 0 && (
                    <div className="pt-1">
                      <p className="text-[10px] text-slate-500 font-semibold mb-1 uppercase tracking-wider">Emailed Contacts for this Job:</p>
                      <div className="flex flex-wrap gap-1.5">
                        {selectedJob.sent_emails.map((eAddr, eIdx) => (
                          <span 
                            key={eIdx}
                            onClick={() => setRecipientEmail(eAddr)}
                            className="px-2 py-0.5 rounded-md text-[10px] font-mono bg-slate-800 hover:bg-slate-700 text-emerald-300 border border-emerald-900/60 cursor-pointer inline-flex items-center gap-1"
                            title="Click to load this email address"
                          >
                            ✓ {eAddr}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                <div className="flex justify-end pt-2">
                  <button
                    onClick={handleSendEmail}
                    disabled={isSending || !recipientEmail}
                    className="bg-indigo-600 hover:bg-indigo-500 disabled:bg-slate-800 disabled:text-slate-500 text-white font-semibold py-3 px-8 rounded-full text-xs uppercase tracking-wider flex items-center gap-2 shadow-lg shadow-indigo-600/30 active:scale-95 transition-all"
                  >
                    <Send className="w-4 h-4" />
                    {isSending ? "Dispatching Email..." : "Send Application Email"}
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <div className="h-full flex flex-col items-center justify-center text-slate-500 py-20 space-y-3">
              <div className="w-16 h-16 rounded-3xl bg-slate-950 border border-slate-800 text-slate-600 flex items-center justify-center shadow-inner">
                <Send size={28} />
              </div>
              <p className="text-sm font-medium text-slate-400">Select a job posting from the left to manage cover letter & outreach.</p>
            </div>
          )}
        </div>

      </div>
    </div>
  );
}
