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
  X,
  ArrowUpDown,
  Loader2,
  AlertTriangle
} from "lucide-react";
import toast from "react-hot-toast";
import Select, { StylesConfig } from "react-select";
import { Pagination } from "@/components/Pagination";
import { useDeleteJobMutation, useGetJobsQuery } from "@/lib/store/api/jobsApi";

interface SortOption {
  value: string;
  label: string;
  sortBy: "score" | "date";
  sortOrder: "desc" | "asc";
}

const sortOptions: SortOption[] = [
  { value: "score-desc", label: "AI Fit Match: Highest First (100% → 0%)", sortBy: "score", sortOrder: "desc" },
  { value: "score-asc", label: "AI Fit Match: Lowest First (0% → 100%)", sortBy: "score", sortOrder: "asc" },
  { value: "date-desc", label: "Date: Newest First (New to Old)", sortBy: "date", sortOrder: "desc" },
  { value: "date-asc", label: "Date: Oldest First (Old to New)", sortBy: "date", sortOrder: "asc" },
];

const customSortSelectStyles: StylesConfig<SortOption, false> = {
  control: (base, state) => ({
    ...base,
    backgroundColor: "#020617",
    borderColor: state.isFocused ? "#6366f1" : "#1e293b",
    borderRadius: "0.75rem",
    minHeight: "34px",
    height: "34px",
    boxShadow: state.isFocused ? "0 0 0 1px #6366f1" : "none",
    fontSize: "0.75rem",
    fontWeight: 600,
    cursor: "pointer",
    transition: "all 0.15s ease",
    "&:hover": {
      borderColor: state.isFocused ? "#6366f1" : "#334155",
    },
  }),
  valueContainer: (base) => ({
    ...base,
    padding: "0 10px",
  }),
  singleValue: (base) => ({
    ...base,
    color: "#e2e8f0",
  }),
  menu: (base) => ({
    ...base,
    backgroundColor: "#0f172a",
    border: "1px solid #1e293b",
    borderRadius: "0.75rem",
    boxShadow: "0 20px 25px -5px rgba(0, 0, 0, 0.6), 0 8px 10px -6px rgba(0, 0, 0, 0.6)",
    overflow: "hidden",
    zIndex: 50,
  }),
  menuList: (base) => ({
    ...base,
    padding: "4px",
  }),
  option: (base, state) => ({
    ...base,
    backgroundColor: state.isSelected
      ? "#4f46e5"
      : state.isFocused
      ? "#1e293b"
      : "transparent",
    color: state.isSelected ? "#ffffff" : "#cbd5e1",
    fontSize: "0.75rem",
    fontWeight: state.isSelected ? 600 : 500,
    borderRadius: "0.5rem",
    padding: "6px 10px",
    cursor: "pointer",
    "&:active": {
      backgroundColor: "#4338ca",
    },
  }),
  indicatorSeparator: () => ({
    display: "none",
  }),
  dropdownIndicator: (base, state) => ({
    ...base,
    color: state.isFocused ? "#818cf8" : "#64748b",
    padding: "4px 8px",
    transition: "color 0.15s ease",
    "&:hover": {
      color: "#cbd5e1",
    },
  }),
};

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
  const [deleteJob] = useDeleteJobMutation();

  const [searchTerm, setSearchTerm] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [sourceFilter, setSourceFilter] = useState("ALL");
  const [selectedJob, setSelectedJob] = useState<Job | null>(null);
  const [jobToDelete, setJobToDelete] = useState<Job | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  // Sorting: 'score' | 'date' (New to Old / Old to New)
  const [sortBy, setSortBy] = useState<"score" | "date">("date");
  const [sortOrder, setSortOrder] = useState<"desc" | "asc">("desc");

  // Date Filtering: Posted At vs Scraped At (exact date or range)
  const [dateField, setDateField] = useState<"posted" | "scraped">("posted");
  const [dateType, setDateType] = useState<"all" | "exact" | "range">("all");
  const [exactDate, setExactDate] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");

  // Pagination
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(12);
  const [isMounted, setIsMounted] = useState(false);

  useEffect(() => {
    setIsMounted(true);
  }, []);

  // Search debounce
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchTerm);
      setCurrentPage(1);
    }, 350);
    return () => clearTimeout(timer);
  }, [searchTerm]);

  const queryParams = {
    page: currentPage,
    pageSize,
    search: debouncedSearch || undefined,
    status: statusFilter !== "ALL" ? statusFilter : undefined,
    source: sourceFilter !== "ALL" ? sourceFilter : undefined,
    sortBy,
    sortOrder,
    dateField,
    dateType,
    exactDate: dateType === "exact" && exactDate ? exactDate : undefined,
    startDate: dateType === "range" && startDate ? startDate : undefined,
    endDate: dateType === "range" && endDate ? endDate : undefined,
  };

  const { data: jobsResponse, refetch: refetchJobs, isFetching } = useGetJobsQuery(queryParams);

  const [jobs, setJobs] = useState<Job[]>(initialJobs);

  useEffect(() => {
    if (jobsResponse?.jobs && Array.isArray(jobsResponse.jobs)) {
      setJobs(jobsResponse.jobs);
    } else if (initialJobs && !jobsResponse) {
      setJobs(initialJobs);
    }
  }, [jobsResponse, initialJobs]);

  const openDeleteModal = (job: Job, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    setJobToDelete(job);
  };

  const confirmDeleteJob = async () => {
    if (!jobToDelete) return;
    const jobId = jobToDelete._id;
    const refUrl = jobToDelete.ReferenceURL || jobToDelete.ReferenceUrl || jobToDelete.url || "";

    setIsDeleting(true);
    try {
      await deleteJob({ id: jobId, refUrl }).unwrap();
      toast.success("Job removed from saved list.");
      setJobs(prev => prev.filter(j => (j._id && j._id !== jobId) || (j.ReferenceURL && j.ReferenceURL !== refUrl)));
      if (selectedJob?._id === jobId || (refUrl && (selectedJob?.ReferenceURL === refUrl || selectedJob?.url === refUrl))) {
        setSelectedJob(null);
      }
      setJobToDelete(null);
    } catch (err: any) {
      toast.error(err?.data?.error || "Failed to delete job.");
    } finally {
      setIsDeleting(false);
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
      sessionStorage.setItem("autoAnalyzeOnLoad", "true");
      toast.success(`Forwarding '${title}' to JD Parser & Outreach Suite...`);
      router.push("/jd-automation");
    } catch (err) {
      console.error("Storage error:", err);
      router.push("/jd-automation");
    }
  };

  const displayJobs = jobsResponse?.jobs || jobs;
  const totalItems = jobsResponse?.total ?? (jobsResponse?.jobs ? jobsResponse.jobs.length : jobs.length);
  const totalPages = jobsResponse?.totalPages ?? (Math.ceil(totalItems / pageSize) || 1);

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
            <span className="text-xs font-mono font-bold px-2.5 py-0.5 rounded-full bg-indigo-500/10 text-indigo-300 border border-indigo-500/20 flex items-center gap-1.5">
              {isFetching && <Loader2 size={12} className="animate-spin text-indigo-400" />}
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
            disabled={isFetching}
            className="px-3.5 py-2 rounded-xl bg-slate-950 hover:bg-slate-800 text-slate-300 border border-slate-800 text-xs font-semibold flex items-center gap-1.5 transition-colors disabled:opacity-50 cursor-pointer"
            title="Refresh database records"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-indigo-400 ${isFetching ? "animate-spin" : ""}`} />
            Refresh
          </button>
        </div>
      </div>

      {/* Filter & Sort Toolbar */}
      <div className="bg-slate-900/50 p-4 rounded-2xl border border-slate-800/80 space-y-3.5">
        
        {/* Row 1: Search & Status / Source Selectors */}
        <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3">
          
          {/* Search Bar */}
          <div className="relative w-full lg:w-80">
            <Search className="absolute left-3.5 top-2.5 w-4 h-4 text-slate-500" />
            <input
              type="text"
              placeholder="Search title, company, location..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-9 pr-8 py-2 bg-slate-950 border border-slate-800 rounded-xl text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
            />
            {searchTerm && (
              <button
                onClick={() => setSearchTerm("")}
                className="absolute right-2.5 top-2.5 text-slate-500 hover:text-slate-300 cursor-pointer"
                title="Clear search"
              >
                <X size={14} />
              </button>
            )}
          </div>

          {/* Source & Status Selector */}
          <div className="flex flex-wrap items-center gap-2">
            {/* Source Selector */}
            <div className="flex items-center bg-slate-950 rounded-xl p-1 border border-slate-800 text-xs">
              {["ALL", "LINKEDIN", "INDEED"].map(src => (
                <button
                  key={src}
                  onClick={() => { setSourceFilter(src); setCurrentPage(1); }}
                  className={`px-3 py-1 rounded-lg font-semibold transition-all cursor-pointer ${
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
                  className={`px-3 py-1 rounded-lg font-semibold transition-all whitespace-nowrap cursor-pointer ${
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

        {/* Row 2: Sorting & Date Filters */}
        <div className="pt-3 border-t border-slate-800/70 flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3 text-xs">
          
          {/* Sorting Control */}
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-slate-400 text-[11px] font-semibold flex items-center gap-1.5 uppercase tracking-wider">
              <ArrowUpDown size={13} className="text-indigo-400" />
              Sort:
            </span>
            <div className="w-64 sm:w-72">
              {isMounted ? (
                <Select<SortOption, false>
                  instanceId="job-sort-select"
                  options={sortOptions}
                  value={sortOptions.find(opt => opt.sortBy === sortBy && opt.sortOrder === sortOrder) || sortOptions[0]}
                  onChange={(selected) => {
                    if (!selected) return;
                    setSortBy(selected.sortBy);
                    setSortOrder(selected.sortOrder);
                    setCurrentPage(1);
                  }}
                  styles={customSortSelectStyles}
                  isSearchable={false}
                />
              ) : (
                <div className="bg-slate-950 border border-slate-800 text-slate-200 font-semibold rounded-xl px-3 py-1.5 text-xs h-[34px] flex items-center">
                  {sortOptions.find(opt => opt.sortBy === sortBy && opt.sortOrder === sortOrder)?.label || sortOptions[0].label}
                </div>
              )}
            </div>
          </div>

          {/* Date Filter Controls */}
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-slate-400 text-[11px] font-semibold flex items-center gap-1.5 uppercase tracking-wider">
              <Calendar size={13} className="text-amber-400" />
              Date:
            </span>

            {/* Target Field: Posted vs Scraped */}
            <div className="flex items-center bg-slate-950 rounded-xl p-0.5 border border-slate-800">
              <button
                type="button"
                onClick={() => { setDateField("posted"); setCurrentPage(1); }}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-all cursor-pointer ${
                  dateField === "posted"
                    ? "bg-amber-500/20 text-amber-300 border border-amber-500/30 shadow-sm"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                Posted Date
              </button>
              <button
                type="button"
                onClick={() => { setDateField("scraped"); setCurrentPage(1); }}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-all cursor-pointer ${
                  dateField === "scraped"
                    ? "bg-amber-500/20 text-amber-300 border border-amber-500/30 shadow-sm"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                Scraped Date
              </button>
            </div>

            {/* Date Mode: Any / Exact / Range */}
            <div className="flex items-center bg-slate-950 rounded-xl p-0.5 border border-slate-800">
              {(["all", "exact", "range"] as const).map(mode => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => { setDateType(mode); setCurrentPage(1); }}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-all cursor-pointer ${
                    dateType === mode
                      ? "bg-indigo-600 text-white shadow-sm"
                      : "text-slate-400 hover:text-slate-200"
                  }`}
                >
                  {mode === "all" ? "Any Time" : mode === "exact" ? "Exact Date" : "Date Range"}
                </button>
              ))}
            </div>

            {/* Exact Date Picker */}
            {dateType === "exact" && (
              <input
                type="date"
                value={exactDate}
                onChange={(e) => { setExactDate(e.target.value); setCurrentPage(1); }}
                className="bg-slate-950 border border-slate-800 rounded-xl px-2.5 py-1 text-xs text-slate-200 focus:outline-none focus:ring-1 focus:ring-indigo-500 [color-scheme:dark]"
              />
            )}

            {/* Date Range Pickers */}
            {dateType === "range" && (
              <div className="flex items-center gap-1.5">
                <input
                  type="date"
                  value={startDate}
                  onChange={(e) => { setStartDate(e.target.value); setCurrentPage(1); }}
                  placeholder="From"
                  className="bg-slate-950 border border-slate-800 rounded-xl px-2.5 py-1 text-xs text-slate-200 focus:outline-none focus:ring-1 focus:ring-indigo-500 [color-scheme:dark]"
                />
                <span className="text-slate-500 text-xs">to</span>
                <input
                  type="date"
                  value={endDate}
                  onChange={(e) => { setEndDate(e.target.value); setCurrentPage(1); }}
                  placeholder="To"
                  className="bg-slate-950 border border-slate-800 rounded-xl px-2.5 py-1 text-xs text-slate-200 focus:outline-none focus:ring-1 focus:ring-indigo-500 [color-scheme:dark]"
                />
              </div>
            )}

            {/* Clear Date Filter Button */}
            {(dateType !== "all" || exactDate || startDate || endDate) && (
              <button
                type="button"
                onClick={() => {
                  setDateType("all");
                  setExactDate("");
                  setStartDate("");
                  setEndDate("");
                  setCurrentPage(1);
                }}
                className="px-2 py-1 rounded-lg bg-slate-950 hover:bg-rose-950/60 text-slate-400 hover:text-rose-300 border border-slate-800 text-[11px] font-medium flex items-center gap-1 transition-colors cursor-pointer"
                title="Reset date filter"
              >
                <X size={12} />
                Reset Date
              </button>
            )}

          </div>

        </div>
      </div>

      {/* Jobs Grid */}
      {displayJobs.length === 0 ? (
        <div className="bg-slate-900/40 border border-slate-800/80 rounded-3xl p-16 text-center space-y-3">
          <Briefcase className="w-10 h-10 text-slate-600 mx-auto" />
          <h3 className="text-base font-bold text-slate-300">No qualifying jobs found</h3>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            {searchTerm || statusFilter !== "ALL" || sourceFilter !== "ALL" || dateType !== "all"
              ? "No postings match your active filter criteria. Try resetting filters."
              : "No jobs have been scraped yet. Configure your rules above and start the Scraper Engine to discover matching opportunities."}
          </p>
        </div>
      ) : (
        <div className={`grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5 transition-opacity duration-200 ${isFetching ? "opacity-60" : "opacity-100"}`}>
          {displayJobs.map((job, idx) => {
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
                      onClick={(e) => openDeleteModal(job, e)}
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
            pageSizeOptions={[12, 24, 48, 96]}
            itemLabel="jobs"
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
              <div className="flex items-center gap-2">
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
                  onClick={() => openDeleteModal(selectedJob)}
                  className="px-3.5 py-2 bg-slate-950 hover:bg-rose-950/70 border border-slate-800 hover:border-rose-900/50 text-slate-400 hover:text-rose-300 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
                  title="Remove saved job"
                >
                  <Trash2 size={13} />
                  Remove
                </button>
              </div>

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

      {/* Delete Confirmation Modal */}
      {jobToDelete && (
        <div 
          className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-md flex items-center justify-center p-4 animate-in fade-in duration-200"
          onClick={() => {
            if (!isDeleting) setJobToDelete(null);
          }}
        >
          <div 
            className="bg-slate-900 border border-slate-800 rounded-2xl max-w-md w-full p-6 shadow-2xl space-y-5 text-left relative"
            onClick={e => e.stopPropagation()}
          >
            <div className="flex items-start gap-4">
              <div className="w-11 h-11 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-400 flex items-center justify-center shrink-0">
                <AlertTriangle size={22} />
              </div>
              <div className="flex-1 min-w-0">
                <h3 className="text-base font-bold text-slate-100 leading-snug">
                  Remove Saved Job?
                </h3>
                <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                  Are you sure you want to remove this job from your saved jobs? This action cannot be undone.
                </p>
              </div>
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => setJobToDelete(null)}
                className="text-slate-500 hover:text-slate-300 transition-colors p-1 rounded-lg"
              >
                <X size={18} />
              </button>
            </div>

            {/* Target Job Info Card */}
            <div className="bg-slate-950/80 border border-slate-800/80 rounded-xl p-3.5 space-y-1.5">
              <div className="text-sm font-semibold text-slate-200 truncate">
                {jobToDelete.Title || jobToDelete.title || "Untitled Position"}
              </div>
              <div className="flex items-center gap-2 text-xs text-slate-400 truncate">
                <Building2 size={13} className="text-slate-500 shrink-0" />
                <span className="truncate">{jobToDelete.Company || jobToDelete.company || "Unknown Company"}</span>
                {(jobToDelete.Location || jobToDelete.location) && (
                  <>
                    <span className="text-slate-600">•</span>
                    <MapPin size={13} className="text-slate-500 shrink-0" />
                    <span className="truncate">{jobToDelete.Location || jobToDelete.location}</span>
                  </>
                )}
              </div>
            </div>

            {/* Actions */}
            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => setJobToDelete(null)}
                className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl text-xs font-semibold transition-colors disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isDeleting}
                onClick={confirmDeleteJob}
                className="px-4 py-2 bg-rose-600 hover:bg-rose-500 active:bg-rose-700 text-white rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-all shadow-lg shadow-rose-600/20 disabled:opacity-50"
              >
                {isDeleting ? (
                  <>
                    <Loader2 size={14} className="animate-spin" />
                    Removing...
                  </>
                ) : (
                  <>
                    <Trash2 size={14} />
                    Remove Job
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
