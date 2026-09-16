"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { 
  Briefcase, 
  Search, 
  RefreshCw, 
  Building2, 
  MapPin, 
  ExternalLink, 
  Sparkles, 
  Trash2, 
  Eye, 
  ArrowRight, 
  CheckCircle, 
  Layers, 
  SlidersHorizontal,
  Calendar,
  Tag,
  Mail,
  X
} from "lucide-react";
import toast from "react-hot-toast";
import { Pagination } from "@/components/Pagination";
import { useDeleteJobMutation, useGetJobsQuery } from "@/lib/store/api/jobsApi";

export interface Job {
  _id?: string;
  title?: string;
  Title?: string;
  company?: string;
  Company?: string;
  location?: string;
  Location?: string;
  contactEmail?: string;
  ContactEmail?: string;
  description?: string;
  Description?: string;
  ReferenceURL?: string;
  ReferenceUrl?: string;
  url?: string;
  Status?: string;
  Score?: number;
  Source?: string;
  source?: string;
  DatePosted?: string;
  date_posted?: string;
  reasoning?: string;
  autoApplied?: boolean;
  sent_emails?: string[];
  updated_at?: string;
}

interface JobClientProps {
  initialJobs: Job[];
}

export default function JobClient({ initialJobs }: JobClientProps) {
  const router = useRouter();
  const { data: jobsResponse, refetch: refetchJobs } = useGetJobsQuery();
  const [deleteJob] = useDeleteJobMutation();

  const [jobs, setJobs] = useState<Job[]>(initialJobs);
  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [sourceFilter, setSourceFilter] = useState("ALL");
  const [selectedJob, setSelectedJob] = useState<Job | null>(null);

  // Pagination
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(12);

  useEffect(() => {
    if (jobsResponse?.jobs && Array.isArray(jobsResponse.jobs)) {
      setJobs(jobsResponse.jobs);
    } else if (initialJobs) {
      setJobs(initialJobs);
    }
  }, [jobsResponse, initialJobs]);

  const handleDeleteJob = async (job: Job, e: React.MouseEvent) => {
    e.stopPropagation();
    const jobId = job._id;
    const refUrl = job.ReferenceURL || job.ReferenceUrl || job.url || "";
    
    if (!confirm(`Remove "${job.Title || job.title}" from your saved jobs?`)) return;

    try {
      await deleteJob({ id: jobId, refUrl }).unwrap();
      toast.success("Job removed.");
      setJobs(prev => prev.filter(j => (j._id && j._id !== jobId) || (j.ReferenceURL && j.ReferenceURL !== refUrl)));
      if (selectedJob?._id === jobId || selectedJob?.ReferenceURL === refUrl) {
        setSelectedJob(null);
      }
    } catch (err: any) {
      toast.error(err?.data?.error || "Failed to delete job.");
    }
  };

  const handleForwardToParser = (job: Job, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    
    const title = job.Title || job.title || "Job Title";
    const company = job.Company || job.company || "Company";
    const refUrl = job.ReferenceURL || job.ReferenceUrl || job.url || "";
    const description = job.Description || job.description || "";
    const contactEmail = job.ContactEmail || job.contactEmail || "";
    const score = job.Score || 0;
    const reasoning = job.reasoning || "";

    const payload = {
      success: true,
      job: {
        Title: title,
        Company: company,
        Location: job.Location || job.location || "Remote",
        ReferenceURL: refUrl,
        Description: description,
        ContactEmail: contactEmail,
        Score: score,
        Status: job.Status || "Filtered"
      },
      extractedEmail: contactEmail,
      score: score,
      reasoning: reasoning
    };

    try {
      sessionStorage.setItem("followUpJob", JSON.stringify(payload));
      sessionStorage.setItem("initialJdText", description);
      sessionStorage.setItem("initialJdUrl", refUrl);
      toast.success(`Forwarding '${title}' to JD Parser & Outreach Suite...`);
      router.push("/jd-automation");
    } catch (err) {
      console.error("Storage error:", err);
      router.push("/jd-automation");
    }
  };

  // Filtering Logic
  const filteredJobs = jobs.filter(job => {
    const title = (job.Title || job.title || "").toLowerCase();
    const company = (job.Company || job.company || "").toLowerCase();
    const loc = (job.Location || job.location || "").toLowerCase();
    const searchLower = searchTerm.toLowerCase();

    const matchesSearch = !searchTerm || title.includes(searchLower) || company.includes(searchLower) || loc.includes(searchLower);
    
    const status = (job.Status || "").toUpperCase();
    const matchesStatus = 
      statusFilter === "ALL" ||
      (statusFilter === "FILTERED" && (status.includes("FILTERED") || status.includes("SCRAPED"))) ||
      (statusFilter === "AUTO-APPLIED" && (status.includes("AUTO-APPLIED") || job.autoApplied)) ||
      (statusFilter === "OUTREACH SENT" && (status.includes("OUTREACH SENT") || (job.sent_emails && job.sent_emails.length > 0))) ||
      (statusFilter === "ENRICHED" && status.includes("ENRICHED")) ||
      (statusFilter === "PENDING" && (status.includes("PENDING") || !status));

    const source = (job.Source || job.source || (job.ReferenceURL?.includes("linkedin") ? "linkedin" : "indeed")).toLowerCase();
    const matchesSource = 
      sourceFilter === "ALL" ||
      (sourceFilter === "LINKEDIN" && source.includes("linkedin")) ||
      (sourceFilter === "INDEED" && source.includes("indeed"));

    return matchesSearch && matchesStatus && matchesSource;
  });

  const totalItems = filteredJobs.length;
  const totalPages = Math.ceil(totalItems / pageSize) || 1;
  const startIndex = (currentPage - 1) * pageSize;
  const paginatedJobs = filteredJobs.slice(startIndex, startIndex + pageSize);

  return (
    <div className="space-y-6">
      
      {/* Header & Controls Bar */}
      <div className="bg-slate-900/80 border border-slate-800/80 rounded-3xl p-6 shadow-xl flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-xl font-bold text-white flex items-center gap-2">
              <Briefcase className="w-5 h-5 text-indigo-400" />
              Filtered & Scraped Job Postings
            </h2>
            <span className="text-xs font-mono font-bold px-2.5 py-0.5 rounded-full bg-indigo-500/10 text-indigo-300 border border-indigo-500/20">
              {totalItems} Qualified
            </span>
          </div>
          <p className="text-xs text-slate-400 mt-1">
            Jobs passing your 2-tier filter rules. Click <span className="text-amber-300 font-semibold">'Forward to JD Parser'</span> on any card to tailor resumes & dispatch outreach.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button 
            onClick={() => { refetchJobs(); router.refresh(); toast.success("Refreshed jobs list"); }}
            className="px-3.5 py-2 rounded-xl bg-slate-950 hover:bg-slate-800 text-slate-300 border border-slate-800 text-xs font-semibold flex items-center gap-1.5 transition-colors"
            title="Refresh database records"
          >
            <RefreshCw className="w-3.5 h-3.5 text-indigo-400" />
            Refresh
          </button>
        </div>
      </div>

      {/* Filter Toolbar */}
      <div className="flex flex-col sm:flex-row items-center justify-between gap-3 bg-slate-900/50 p-4 rounded-2xl border border-slate-800/80">
        
        {/* Search Bar */}
        <div className="relative w-full sm:w-80">
          <Search className="absolute left-3.5 top-2.5 w-4 h-4 text-slate-500" />
          <input
            type="text"
            placeholder="Search title, company, location..."
            value={searchTerm}
            onChange={(e) => { setSearchTerm(e.target.value); setCurrentPage(1); }}
            className="w-full pl-9 pr-4 py-2 bg-slate-950 border border-slate-800 rounded-xl text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
          />
        </div>

        {/* Filter Pills */}
        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
          {/* Source Selector */}
          <div className="flex items-center bg-slate-950 rounded-xl p-1 border border-slate-800 text-xs">
            {["ALL", "LINKEDIN", "INDEED"].map(src => (
              <button
                key={src}
                onClick={() => { setSourceFilter(src); setCurrentPage(1); }}
                className={`px-3 py-1 rounded-lg font-semibold transition-all ${
                  sourceFilter === src 
                    ? "bg-indigo-600 text-white shadow-sm" 
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                {src === "ALL" ? "All Sources" : src}
              </button>
            ))}
          </div>

          {/* Status Selector */}
          <div className="flex items-center bg-slate-950 rounded-xl p-1 border border-slate-800 text-xs overflow-x-auto max-w-full">
            {[
              { id: "ALL", label: "All" },
              { id: "FILTERED", label: "Filtered" },
              { id: "AUTO-APPLIED", label: "Auto-Applied" },
              { id: "OUTREACH SENT", label: "Outreach Sent" },
            ].map(st => (
              <button
                key={st.id}
                onClick={() => { setStatusFilter(st.id); setCurrentPage(1); }}
                className={`px-3 py-1 rounded-lg font-semibold transition-all whitespace-nowrap ${
                  statusFilter === st.id 
                    ? "bg-amber-500/20 text-amber-300 border border-amber-500/30" 
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                {st.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Jobs Grid */}
      {paginatedJobs.length === 0 ? (
        <div className="bg-slate-900/40 border border-slate-800/80 rounded-3xl p-16 text-center space-y-3">
          <Briefcase className="w-10 h-10 text-slate-600 mx-auto" />
          <h3 className="text-base font-bold text-slate-300">No qualifying jobs found</h3>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            {searchTerm || statusFilter !== "ALL" || sourceFilter !== "ALL"
              ? "No postings match your active filter criteria. Try resetting filters."
              : "No jobs have been scraped yet. Configure your rules above and start the Scraper Engine to discover matching opportunities."}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {paginatedJobs.map((job, idx) => {
            const title = job.Title || job.title || "Job Title";
            const company = job.Company || job.company || "Company";
            const location = job.Location || job.location || "Remote";
            const score = typeof job.Score === "number" ? job.Score : 0;
            const refUrl = job.ReferenceURL || job.ReferenceUrl || job.url || "";
            const status = job.Status || "Filtered";
            const source = (job.Source || job.source || (refUrl.includes("linkedin") ? "LinkedIn" : "Indeed"));
            const datePosted = job.DatePosted || job.date_posted || "Recent";

            const isAutoApplied = status.toLowerCase().includes("auto-applied") || job.autoApplied;
            const isOutreachSent = status.toLowerCase().includes("outreach sent") || (job.sent_emails && job.sent_emails.length > 0);

            return (
              <div
                key={job._id || idx}
                onClick={() => setSelectedJob(job)}
                className="bg-slate-900/80 hover:bg-slate-900 border border-slate-800/80 hover:border-indigo-500/40 rounded-3xl p-5 shadow-xl transition-all group flex flex-col justify-between cursor-pointer space-y-4 relative overflow-hidden"
              >
                <div className="space-y-3">
                  {/* Top Bar: Source & Status Badges */}
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-full bg-slate-950 border border-slate-800 text-slate-400 uppercase">
                      {source}
                    </span>

                    <div className="flex items-center gap-1.5">
                      {isAutoApplied ? (
                        <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-full bg-emerald-950 text-emerald-300 border border-emerald-800 flex items-center gap-1">
                          <CheckCircle size={10} />
                          AUTO-APPLIED
                        </span>
                      ) : isOutreachSent ? (
                        <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-full bg-emerald-950 text-emerald-300 border border-emerald-800 flex items-center gap-1">
                          <CheckCircle size={10} />
                          OUTREACH SENT
                        </span>
                      ) : status === "Enriched" ? (
                        <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-full bg-indigo-950 text-indigo-300 border border-indigo-800 flex items-center gap-1">
                          <Sparkles size={10} />
                          ENRICHED
                        </span>
                      ) : (
                        <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-full bg-amber-950/80 text-amber-300 border border-amber-800/80 flex items-center gap-1">
                          <Tag size={10} />
                          FILTERED
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Title & Company */}
                  <div>
                    <h3 className="text-base font-extrabold text-white group-hover:text-indigo-300 transition-colors line-clamp-1 leading-snug">
                      {title}
                    </h3>
                    <p className="text-xs font-semibold text-slate-400 flex items-center gap-1.5 mt-1">
                      <Building2 size={13} className="text-slate-500 shrink-0" />
                      <span className="truncate">{company}</span>
                    </p>
                    <p className="text-[11px] text-slate-500 flex items-center gap-1.5 mt-0.5">
                      <MapPin size={12} className="text-slate-600 shrink-0" />
                      <span className="truncate">{location}</span>
                    </p>
                  </div>

                  {/* Match Score & Date */}
                  <div className="bg-slate-950/70 p-3 rounded-2xl border border-slate-800/80 space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-slate-400 font-medium flex items-center gap-1">
                        <Sparkles size={12} className="text-amber-400" />
                        AI Fit Match
                      </span>
                      <span className="font-mono font-bold text-emerald-400">{score}%</span>
                    </div>
                    <div className="w-full bg-slate-900 h-1.5 rounded-full overflow-hidden">
                      <div 
                        className="bg-gradient-to-r from-indigo-500 via-amber-400 to-emerald-400 h-full rounded-full transition-all"
                        style={{ width: `${Math.min(100, Math.max(10, score))}%` }}
                      />
                    </div>
                  </div>
                </div>

                {/* Card CTA Actions */}
                <div className="pt-3 border-t border-slate-800/80 flex items-center justify-between gap-2">
                  <span className="text-[10px] text-slate-500 font-mono flex items-center gap-1">
                    <Calendar size={11} />
                    {datePosted}
                  </span>

                  <div className="flex items-center gap-1.5">
                    <button
                      onClick={(e) => handleDeleteJob(job, e)}
                      className="p-2 rounded-xl bg-slate-950 hover:bg-rose-950/80 text-slate-500 hover:text-rose-300 border border-slate-800 transition-colors"
                      title="Remove job"
                    >
                      <Trash2 size={13} />
                    </button>

                    <button
                      onClick={(e) => handleForwardToParser(job, e)}
                      className="px-3.5 py-1.5 rounded-xl bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-600 hover:to-amber-700 text-slate-950 font-bold text-xs flex items-center gap-1.5 transition-all shadow-md shadow-amber-500/10 active:scale-95 shrink-0"
                      title="Forward to JD Automation Suite"
                    >
                      <Sparkles size={13} />
                      Forward to JD Parser
                      <ArrowRight size={13} />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Pagination Controls */}
      {totalItems > 0 && (
        <div className="mt-6 pt-4 border-t border-slate-800 flex justify-center">
          <Pagination
            currentPage={currentPage}
            totalPages={totalPages}
            totalItems={totalItems}
            pageSize={pageSize}
            onPageChange={(p) => setCurrentPage(p)}
            onPageSizeChange={(sz) => {
              setPageSize(sz);
              setCurrentPage(1);
            }}
          />
        </div>
      )}

      {/* Quick Job Details Modal */}
      {selectedJob && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-md flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-slate-900 border border-slate-800 rounded-3xl max-w-2xl w-full max-h-[85vh] overflow-y-auto p-6 space-y-5 shadow-2xl relative animate-in fade-in zoom-in-95 duration-150">
            
            <div className="flex items-start justify-between border-b border-slate-800 pb-4">
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded bg-indigo-500/10 border border-indigo-500/20 text-indigo-300 uppercase">
                    {selectedJob.Source || selectedJob.source || "Job Posting"}
                  </span>
                  <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded bg-amber-500/10 border border-amber-500/20 text-amber-300">
                    {selectedJob.Status || "Filtered"}
                  </span>
                </div>
                <h3 className="text-xl font-black text-white mt-1.5">{selectedJob.Title || selectedJob.title}</h3>
                <p className="text-xs font-semibold text-slate-400 mt-0.5 flex items-center gap-1.5">
                  <Building2 size={13} className="text-indigo-400" />
                  {selectedJob.Company || selectedJob.company} • {selectedJob.Location || selectedJob.location || "Remote"}
                </p>
              </div>

              <button
                onClick={() => setSelectedJob(null)}
                className="p-1.5 rounded-xl bg-slate-950 border border-slate-800 text-slate-400 hover:text-white"
              >
                <X size={18} />
              </button>
            </div>

            {/* AI Fit Match Summary */}
            <div className="bg-slate-950/80 p-4 rounded-2xl border border-slate-800/80 space-y-2">
              <div className="flex items-center justify-between text-xs font-bold">
                <span className="text-slate-300 flex items-center gap-1.5">
                  <Sparkles size={14} className="text-amber-400" />
                  AI Evaluation Match Score
                </span>
                <span className="font-mono text-emerald-400 text-sm">{selectedJob.Score || 0}%</span>
              </div>
              {selectedJob.reasoning && (
                <p className="text-xs text-slate-400 leading-relaxed font-sans bg-slate-900/60 p-3 rounded-xl border border-slate-800">
                  {selectedJob.reasoning}
                </p>
              )}
            </div>

            {/* Full JD Description */}
            <div className="space-y-2">
              <label className="text-xs font-bold text-slate-400 uppercase tracking-wider">Job Description</label>
              <div className="bg-slate-950 p-4 rounded-2xl border border-slate-800 text-xs font-mono text-slate-300 max-h-64 overflow-y-auto leading-relaxed whitespace-pre-wrap">
                {selectedJob.Description || selectedJob.description || "No description text provided."}
              </div>
            </div>

            {/* Footer Actions */}
            <div className="pt-3 border-t border-slate-800 flex items-center justify-between gap-3">
              {(selectedJob.ReferenceURL || selectedJob.url) && (
                <a
                  href={selectedJob.ReferenceURL || selectedJob.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
                >
                  <ExternalLink size={13} />
                  View Original Posting
                </a>
              )}

              <button
                onClick={() => {
                  const j = selectedJob;
                  setSelectedJob(null);
                  handleForwardToParser(j);
                }}
                className="ml-auto bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-600 hover:to-amber-700 text-slate-950 font-bold px-5 py-2.5 rounded-xl text-xs flex items-center gap-2 shadow-lg shadow-amber-500/20 active:scale-95 transition-all"
              >
                <Sparkles size={14} />
                Forward to JD Parser & Outreach
                <ArrowRight size={14} />
              </button>
            </div>

          </div>
        </div>
      )}

    </div>
  );
}
