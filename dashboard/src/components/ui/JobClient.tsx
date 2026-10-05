"use client";

import { useState, useEffect } from "react";
import RecruiterFinder from "@/components/ui/RecruiterFinder";
import { useRouter, useSearchParams, usePathname } from "next/navigation";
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
  AlertTriangle,
  RotateCcw,
  Archive,
  Inbox
} from "lucide-react";
import toast from "react-hot-toast";
import Select, { StylesConfig } from "react-select";
import { Pagination } from "@/components/Pagination";
import { useDeleteJobMutation, useRestoreJobMutation, useGetJobsQuery, useCleanUpJobsMutation } from "@/lib/store/api/jobsApi";
import { useAppDispatch } from "@/lib/store/hooks";
import { setForwardedJob } from "@/lib/store/slices/jdAutomationSlice";
import { JobStatusBadge } from "@/components/ui/JobStatusBadge";
import { JobStatus } from "@/types/jobStatus";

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
  Status?: JobStatus | string;
  Score?: number;
  Source?: string;
  source?: string;
  DatePosted?: string;
  date_posted?: string;
  reasoning?: string;
  autoApplied?: boolean;
  sent_emails?: string[];
  updated_at?: string;
  isDeleted?: boolean;
  deletedAt?: string;
  deletionReason?: string;
  subReason?: string;
  customFeedbackNote?: string;
  restoredAt?: string;
}

interface JobClientProps {
  initialJobs?: Job[];
}

const DELETION_REASONS = [
  { id: "tech_mismatch", label: "Tech Stack Mismatch", icon: "🛠️", desc: "Wrong framework/language (e.g. Angular, PHP, Java)" },
  { id: "exp_mismatch", label: "Experience Mismatch", icon: "📈", desc: "Too senior/junior or requires management" },
  { id: "location_onsite", label: "Location / On-site", icon: "📍", desc: "Not remote or non-desired city" },
  { id: "agency_recruiter", label: "Agency / Recruiter", icon: "🏢", desc: "Third-party staffing agency or body shop" },
  { id: "poor_jd", label: "Vague / Ghost Job", icon: "⚠️", desc: "Incomplete description or spam posting" },
  { id: "general_dislike", label: "Not Interested", icon: "👎", desc: "General mismatch / not a fit" },
];

const RED_PALETTE = [
  "#641220", "#6e1423", "#85182a", "#a11d33", "#a71e34",
  "#b21e35", "#bd1f36", "#c71f37", "#da1e37", "#e01e37"
];

const ORANGE_PALETTE = [
  "#ff4800", "#ff5400", "#ff6000", "#ff6d00", "#ff7900",
  "#ff8500", "#ff9100", "#ff9e00", "#ffaa00", "#ffb600"
];

const GREEN_PALETTE = [
  "#143601", "#1a4301", "#245501", "#538d22", "#73a942", "#aad576"
];

export function getScoreColor(score: number): string {
  const clamped = Math.max(0, Math.min(100, Math.round(score)));

  // Lowest (0 - 49%): Red Palette (10 shades from dark maroon to crimson)
  if (clamped < 50) {
    const idx = Math.min(RED_PALETTE.length - 1, Math.max(0, Math.floor((clamped / 50) * RED_PALETTE.length)));
    return RED_PALETTE[idx];
  }

  // Mid (50 - 74%): Orange Palette (10 shades from deep orange to amber)
  if (clamped < 75) {
    const idx = Math.min(ORANGE_PALETTE.length - 1, Math.max(0, Math.floor(((clamped - 50) / 25) * ORANGE_PALETTE.length)));
    return ORANGE_PALETTE[idx];
  }

  // Highest (75 - 100%): Green Palette (6 shades from deep green to bright lime)
  const idx = Math.min(GREEN_PALETTE.length - 1, Math.max(0, Math.floor(((clamped - 75) / 26) * GREEN_PALETTE.length)));
  return GREEN_PALETTE[idx];
}

export default function JobClient({ initialJobs = [] }: JobClientProps) {
  const router = useRouter();
  const dispatch = useAppDispatch();
  const searchParams = useSearchParams();
  const pathname = usePathname();
  const [deleteJob] = useDeleteJobMutation();
  const [restoreJob, { isLoading: isRestoring }] = useRestoreJobMutation();

  const [viewMode, setViewMode] = useState<"active" | "deleted">("active");
  const [selectedSubReason, setSelectedSubReason] = useState("tech_mismatch");
  const [customNote, setCustomNote] = useState("");

  const [searchTerm, setSearchTerm] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [sourceFilter, setSourceFilter] = useState("ALL");
  const [selectedJob, setSelectedJob] = useState<Job | null>(null);
  const [jobToDelete, setJobToDelete] = useState<Job | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  // Sorting derived directly from URL search params (URL as single source of truth)
  const sortByParam = searchParams.get("sortBy");
  const sortOrderParam = searchParams.get("sortOrder");
  const sortBy: "score" | "date" = sortByParam === "score" ? "score" : "date";
  const sortOrder: "desc" | "asc" = sortOrderParam === "asc" ? "asc" : "desc";

  const handleSortChange = (opt: SortOption | null) => {
    if (!opt) return;
    const params = new URLSearchParams(searchParams.toString());
    params.set("sortBy", opt.sortBy);
    params.set("sortOrder", opt.sortOrder);
    params.set("page", "1");
    setCurrentPage(1);
    router.push(`${pathname}?${params.toString()}`, { scroll: false });
  };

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

  // Data Cleanup Modal State
  const [isCleanupModalOpen, setIsCleanupModalOpen] = useState(false);
  const [cleanupDateRange, setCleanupDateRange] = useState<"all" | "range">("all");
  const [cleanupStartDate, setCleanupStartDate] = useState("");
  const [cleanupEndDate, setCleanupEndDate] = useState("");
  const [cleanupDateField, setCleanupDateField] = useState<"scraped" | "posted">("scraped");
  const [cleanupDeleteType, setCleanupDeleteType] = useState<"soft" | "permanent">("soft");
  const [cleanupPermanentScope, setCleanupPermanentScope] = useState<"active_only" | "all_including_archived">("active_only");
  const [cleanupTarget, setCleanupTarget] = useState<"unprocessed" | "all">("unprocessed");
  const [permanentConfirmed, setPermanentConfirmed] = useState(false);
  const [cleanUpJobsMutation, { isLoading: isCleaningUp }] = useCleanUpJobsMutation();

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
    deleted: viewMode === "deleted" ? true : undefined,
  };

  const { data: jobsResponse, refetch: refetchJobs, isFetching, isLoading } = useGetJobsQuery(queryParams);

  const [jobs, setJobs] = useState<Job[]>(initialJobs);

  useEffect(() => {
    if (jobsResponse?.jobs && Array.isArray(jobsResponse.jobs)) {
      setJobs(jobsResponse.jobs);
    } else if (initialJobs.length > 0 && !jobsResponse) {
      setJobs(initialJobs);
    }
  }, [jobsResponse, initialJobs]);

  const openDeleteModal = (job: Job, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    setJobToDelete(job);
    setSelectedSubReason("tech_mismatch");
    setCustomNote("");
  };

  const confirmDeleteJob = async (isPermanent: boolean = false) => {
    if (!jobToDelete) return;
    const jobId = jobToDelete._id;
    const refUrl = jobToDelete.ReferenceURL || jobToDelete.ReferenceUrl || jobToDelete.url || "";

    setIsDeleting(true);
    try {
      await deleteJob({
        id: jobId,
        refUrl,
        reason: "manual_reject",
        subReason: selectedSubReason,
        customNote: customNote.trim() || undefined,
        permanent: isPermanent,
      }).unwrap();
      if (isPermanent) {
        toast.success("Job permanently deleted from database.");
      } else {
        toast.success("Job hidden from feed (feedback recorded for AI tuning).");
      }
      setJobs(prev => prev.filter(j => (j._id && j._id !== jobId) || (j.ReferenceURL && j.ReferenceURL !== refUrl)));
      if (selectedJob?._id === jobId || (refUrl && (selectedJob?.ReferenceURL === refUrl || selectedJob?.url === refUrl))) {
        setSelectedJob(null);
      }
      setJobToDelete(null);
      setCustomNote("");
      setSelectedSubReason("tech_mismatch");
    } catch (err: any) {
      toast.error(err?.data?.error || "Failed to delete job.");
    } finally {
      setIsDeleting(false);
    }
  };

  const handleExecuteCleanup = async () => {
    if (cleanupDeleteType === "permanent" && !permanentConfirmed) {
      toast.error("Please confirm that you understand permanent deletion is irreversible.");
      return;
    }

    if (cleanupDateRange === "range" && !cleanupStartDate && !cleanupEndDate) {
      toast.error("Please specify at least a start or end date for the date range.");
      return;
    }

    try {
      const res = await cleanUpJobsMutation({
        dateRange: cleanupDateRange,
        startDate: cleanupDateRange === "range" && cleanupStartDate ? cleanupStartDate : undefined,
        endDate: cleanupDateRange === "range" && cleanupEndDate ? cleanupEndDate : undefined,
        dateField: cleanupDateField,
        deleteType: cleanupDeleteType,
        permanentScope: cleanupDeleteType === "permanent" ? cleanupPermanentScope : undefined,
        target: cleanupTarget,
      }).unwrap();

      toast.success(res.message || `Cleaned up ${res.count} jobs successfully.`);
      setIsCleanupModalOpen(false);
      setPermanentConfirmed(false);
      refetchJobs();
    } catch (err: any) {
      toast.error(err?.data?.error || err?.message || "Failed to execute data cleanup.");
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
    const jobId = job._id;

    const payload = {
      success: true,
      job: {
        _id: jobId,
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

    dispatch(
      setForwardedJob({
        followUpJob: payload as any,
        initialJdText: description,
        initialJdUrl: refUrl,
        autoAnalyzeOnLoad: true,
      })
    );

    // Auto soft-delete from active feed so it doesn't clutter current qualified jobs
    deleteJob({
      id: jobId,
      refUrl,
      reason: "forwarded_to_parser",
      subReason: "pipeline_forwarded",
      customNote: "Forwarded to JD Automation Suite"
    });

    // Optimistically remove from active list
    setJobs(prev => prev.filter(j => (j._id && j._id !== jobId) || (j.ReferenceURL && j.ReferenceURL !== refUrl)));

    toast.success(`Forwarding '${title}' to JD Parser (archived from feed)...`);
    router.push("/jd-automation");
  };

  const handleRestoreJob = async (job: Job, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    const jobId = job._id;
    const refUrl = job.ReferenceURL || job.ReferenceUrl || job.url || "";

    try {
      await restoreJob({ id: jobId, refUrl }).unwrap();
      toast.success(`Restored '${job.Title || "Job"}' back to active feed!`);
      setJobs(prev => prev.filter(j => (j._id && j._id !== jobId) || (j.ReferenceURL && j.ReferenceURL !== refUrl)));
      if (selectedJob?._id === jobId || (refUrl && (selectedJob?.ReferenceURL === refUrl || selectedJob?.url === refUrl))) {
        setSelectedJob(null);
      }
    } catch (err: any) {
      toast.error(err?.data?.error || "Failed to restore job.");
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
              {viewMode === "active" ? "Filtered & Scraped Job Postings" : "Archived & Soft-Deleted JDs"}
            </h2>
            <span className="text-xs font-mono font-bold px-2.5 py-0.5 rounded-full bg-indigo-500/10 text-indigo-300 border border-indigo-500/20 flex items-center gap-1.5">
              {isFetching && <Loader2 size={12} className="animate-spin text-indigo-400" />}
              {totalItems} {viewMode === "active" ? "Qualified" : "Archived"}
            </span>
          </div>
          <p className="text-xs text-slate-400 mt-1">
            {viewMode === "active"
              ? <>Jobs passing your 2-tier filter rules. Click <span className="text-amber-300 font-semibold">'Forward to JD Parser'</span> on any card to tailor resumes & dispatch outreach.</>
              : "Soft-deleted jobs hidden from your active feed. Review recorded AI feedback reasons or restore any job back to your feed."}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Feed View Switcher Tabs */}
          <div className="flex items-center bg-slate-950 p-1 rounded-xl border border-slate-800 text-xs font-semibold">
            <button
              onClick={() => { setViewMode("active"); setCurrentPage(1); }}
              className={`px-3 py-1.5 rounded-lg flex items-center gap-1.5 transition-all cursor-pointer ${viewMode === "active"
                ? "bg-indigo-600 text-white shadow-md shadow-indigo-600/30"
                : "text-slate-400 hover:text-slate-200"
                }`}
            >
              <Inbox size={13} />
              Active Feed
            </button>
            <button
              onClick={() => { setViewMode("deleted"); setCurrentPage(1); }}
              className={`px-3 py-1.5 rounded-lg flex items-center gap-1.5 transition-all cursor-pointer ${viewMode === "deleted"
                ? "bg-rose-600/90 text-white shadow-md shadow-rose-600/30"
                : "text-slate-400 hover:text-slate-200"
                }`}
            >
              <Archive size={13} />
              Archived JDs
            </button>
          </div>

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
              {["ALL", "LINKEDIN", "INDEED", "HIRIST", "NAUKRI"].map(src => (
                <button
                  key={src}
                  onClick={() => { setSourceFilter(src); setCurrentPage(1); }}
                  className={`px-2.5 py-1 rounded-lg text-xs font-medium transition-all cursor-pointer ${sourceFilter === src
                    ? "bg-indigo-600 text-white shadow-sm"
                    : "text-slate-400 hover:text-slate-200"
                    }`}
                >
                  {src === "ALL" ? "All Sources" : src === "HIRIST" ? "Hirist" : src === "NAUKRI" ? "Naukri" : src}
                </button>
              ))}
            </div>

            {/* Status Selector */}
            <div className="flex items-center bg-slate-950 rounded-xl p-1 border border-slate-800 text-xs">
              {["ALL", "FILTERED", "AUTO-APPLIED", "OUTREACH SENT"].map(st => (
                <button
                  key={st}
                  onClick={() => { setStatusFilter(st); setCurrentPage(1); }}
                  className={`px-2.5 py-1 rounded-lg text-xs font-medium transition-all cursor-pointer ${statusFilter === st
                    ? "bg-indigo-600 text-white shadow-sm"
                    : "text-slate-400 hover:text-slate-200"
                    }`}
                >
                  {st === "ALL" ? "All Statuses" : st}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Row 2: Sort & Date Filters */}
        <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3 pt-2 border-t border-slate-800/60 text-xs">

          {/* Left: Sorting Select */}
          <div className="w-full lg:w-96">
            {isMounted ? (
              <Select<SortOption, false>
                instanceId="job-sort-select"
                options={sortOptions}
                value={sortOptions.find(o => o.sortBy === sortBy && o.sortOrder === sortOrder) || sortOptions[2]}
                onChange={handleSortChange}
                styles={customSortSelectStyles}
                isSearchable={false}
                aria-label="Sort options"
              />
            ) : (
              <div className="bg-slate-950 border border-slate-800 text-slate-200 font-semibold rounded-xl px-3 py-1.5 text-xs h-[34px] flex items-center">
                {sortOptions.find(o => o.sortBy === sortBy && o.sortOrder === sortOrder)?.label || sortOptions[2].label}
              </div>
            )}
          </div>

          {/* Right: Date Filter Controls */}
          <div className="flex flex-wrap items-center gap-2 text-xs">
            {/* Date Field Switcher */}
            <div className="flex items-center bg-slate-950 rounded-xl p-1 border border-slate-800">
              <button
                type="button"
                onClick={() => setDateField("posted")}
                className={`px-2 py-1 rounded-lg text-[11px] font-medium transition-all cursor-pointer ${dateField === "posted"
                  ? "bg-slate-800 text-indigo-300"
                  : "text-slate-500 hover:text-slate-300"
                  }`}
              >
                Date Posted
              </button>
              <button
                type="button"
                onClick={() => setDateField("scraped")}
                className={`px-2 py-1 rounded-lg text-[11px] font-medium transition-all cursor-pointer ${dateField === "scraped"
                  ? "bg-slate-800 text-indigo-300"
                  : "text-slate-500 hover:text-slate-300"
                  }`}
              >
                Date Scraped
              </button>
            </div>

            {/* Date Type Selector */}
            <div className="flex items-center bg-slate-950 rounded-xl p-1 border border-slate-800">
              {(["all", "exact", "range"] as const).map(dt => (
                <button
                  key={dt}
                  type="button"
                  onClick={() => { setDateType(dt); setCurrentPage(1); }}
                  className={`px-2 py-1 rounded-lg text-[11px] font-medium transition-all cursor-pointer ${dateType === dt
                    ? "bg-indigo-600 text-white shadow-sm"
                    : "text-slate-500 hover:text-slate-300"
                    }`}
                >
                  {dt === "all" ? "Any Date" : dt === "exact" ? "Exact Date" : "Date Range"}
                </button>
              ))}
            </div>

            {/* Exact Date Picker */}
            {dateType === "exact" && (
              <input
                type="date"
                value={exactDate}
                onChange={(e) => { setExactDate(e.target.value); setCurrentPage(1); }}
                className="px-2.5 py-1 bg-slate-950 border border-slate-800 rounded-xl text-[11px] text-slate-200 focus:outline-none focus:ring-1 focus:ring-indigo-500 [color-scheme:dark]"
              />
            )}

            {/* Date Range Pickers */}
            {dateType === "range" && (
              <div className="flex items-center gap-1.5">
                <input
                  type="date"
                  value={startDate}
                  onChange={(e) => { setStartDate(e.target.value); setCurrentPage(1); }}
                  className="px-2.5 py-1 bg-slate-950 border border-slate-800 rounded-xl text-[11px] text-slate-200 focus:outline-none focus:ring-1 focus:ring-indigo-500 [color-scheme:dark]"
                  placeholder="Start"
                />
                <span className="text-slate-600">to</span>
                <input
                  type="date"
                  value={endDate}
                  onChange={(e) => { setEndDate(e.target.value); setCurrentPage(1); }}
                  className="px-2.5 py-1 bg-slate-950 border border-slate-800 rounded-xl text-[11px] text-slate-200 focus:outline-none focus:ring-1 focus:ring-indigo-500 [color-scheme:dark]"
                  placeholder="End"
                />
              </div>
            )}
          </div>

          {/* Data Cleanup CTA */}
          <button
            type="button"
            onClick={() => {
              setIsCleanupModalOpen(true);
              setPermanentConfirmed(false);
            }}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 border border-rose-500/30 hover:border-rose-500/50 shadow-sm transition-all duration-150 cursor-pointer active:scale-95 shrink-0"
            title="Clean up unprocessed scraped job postings"
          >
            <Trash2 size={13} className="text-rose-400" />
            <span>Data Cleanup</span>
          </button>
        </div>
      </div>

      {/* Main Jobs Listing Grid */}
      {isLoading && jobs.length === 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="bg-slate-900/60 border border-slate-800/80 rounded-3xl p-5 space-y-4 animate-pulse">
              <div className="flex justify-between items-center">
                <div className="h-4 w-16 bg-slate-800 rounded-full" />
                <div className="h-4 w-20 bg-slate-800 rounded-full" />
              </div>
              <div className="space-y-2">
                <div className="h-5 w-3/4 bg-slate-800 rounded-lg" />
                <div className="h-4 w-1/2 bg-slate-800 rounded-lg" />
              </div>
              <div className="h-10 bg-slate-800/60 rounded-xl" />
            </div>
          ))}
        </div>
      ) : displayJobs.length === 0 ? (
        <div className="bg-slate-900/40 border border-slate-800/60 rounded-3xl p-12 text-center space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-indigo-500/10 text-indigo-400 flex items-center justify-center mx-auto">
            {viewMode === "active" ? <Briefcase size={24} /> : <Archive size={24} />}
          </div>
          <h3 className="text-base font-bold text-white">
            {viewMode === "active" ? "No qualified jobs found" : "No archived or soft-deleted jobs"}
          </h3>
          <p className="text-xs text-slate-400 max-w-sm mx-auto">
            {viewMode === "active"
              ? "Try adjusting your search query, clearing filters, or running a fresh scraper run to discover opportunities."
              : "When you remove jobs from your active feed or forward them to the parser, they will be preserved here."}
          </p>
        </div>
      ) : (
        <div className={`grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5 transition-opacity duration-200 ${isFetching ? "opacity-60" : "opacity-100"}`}>
          {displayJobs.map((job, idx) => {
            const title = job.Title || job.title || "Untitled Position";
            const company = job.Company || job.company || "Unknown Company";
            const location = job.Location || job.location || "Location not specified";
            const score = typeof job.Score === "number" ? job.Score : 0;
            const refUrl = job.ReferenceURL || job.ReferenceUrl || job.url || "";
            const isLinkedIn = (job.Source || job.source || "").toLowerCase().includes("linkedin") || refUrl.includes("linkedin");
            const isHirist = (job.Source || job.source || "").toLowerCase().includes("hirist") || refUrl.includes("hirist");
            const isNaukri = (job.Source || job.source || "").toLowerCase().includes("naukri") || refUrl.includes("naukri");
            const datePosted = job.DatePosted || job.date_posted || "Recently";

            return (
              <div
                key={job._id || idx}
                onClick={() => setSelectedJob(job)}
                className="bg-slate-900/80 hover:bg-slate-900 border border-slate-800/80 hover:border-indigo-500/40 rounded-3xl p-5 shadow-xl transition-all group flex flex-col justify-between cursor-pointer space-y-4 relative overflow-hidden"
              >
                <div className="space-y-3">
                  {/* Top Meta: Source Tag & Status */}
                  <div className="flex items-center justify-between gap-2">
                    <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-mono font-bold uppercase tracking-wider flex items-center gap-1 ${isNaukri
                      ? "bg-amber-500/10 text-amber-300 border border-amber-500/20"
                      : isHirist
                        ? "bg-teal-500/10 text-teal-300 border border-teal-500/20"
                        : isLinkedIn
                          ? "bg-sky-500/10 text-sky-400 border border-sky-500/20"
                          : "bg-indigo-500/10 text-indigo-400 border border-indigo-500/20"
                      }`}>
                      {isNaukri ? "Naukri" : isHirist ? "Hirist" : isLinkedIn ? "LinkedIn" : "Indeed"}
                    </span>

                    <JobStatusBadge status={job.Status} />
                  </div>

                  {/* Title & Company */}
                  <div>
                    <h3 className="text-base font-extrabold text-white group-hover:text-indigo-300 transition-colors line-clamp-1 leading-snug" title={title}>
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

                  {/* Score Indicator */}
                  <div className="bg-slate-950/70 p-3 rounded-2xl border border-slate-800/80 space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-slate-400 font-medium flex items-center gap-1">
                        <Sparkles size={12} className="text-amber-400" />
                        AI Fit Match
                      </span>
                      <span
                        className="font-mono font-bold"
                        style={{ color: getScoreColor(score) }}
                      >
                        {score}%
                      </span>
                    </div>
                    <div className="w-full bg-slate-900 h-1.5 rounded-full overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all"
                        style={{
                          width: `${Math.min(100, Math.max(10, score))}%`,
                          backgroundColor: getScoreColor(score)
                        }}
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

                  {viewMode === "active" ? (
                    <div className="flex items-center gap-1.5">
                      <button
                        onClick={(e) => openDeleteModal(job, e)}
                        className="p-2 rounded-xl bg-slate-950 hover:bg-rose-950/80 text-slate-500 hover:text-rose-300 border border-slate-800 transition-colors cursor-pointer"
                        title="Remove / soft-delete job from feed"
                      >
                        <Trash2 size={13} />
                      </button>

                      <button
                        onClick={(e) => handleForwardToParser(job, e)}
                        className="px-3.5 py-1.5 rounded-xl bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-600 hover:to-amber-700 text-slate-950 font-bold text-xs flex items-center gap-1.5 transition-all shadow-md shadow-amber-500/10 active:scale-95 shrink-0 cursor-pointer"
                        title="Forward to JD Automation Suite (archives from active feed)"
                      >
                        <Sparkles size={13} />
                        Forward to JD Parser
                        <ArrowRight size={13} />
                      </button>
                    </div>
                  ) : (
                    <div className="flex items-center gap-2">
                      {job.deletionReason === 'forwarded_to_parser' ? (
                        <span className="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-amber-500/10 text-amber-300 border border-amber-500/20 truncate max-w-[130px]" title="Forwarded to parser">
                          Forwarded
                        </span>
                      ) : job.deletionReason === 'rejected_post_parsing' ? (
                        <span className="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-orange-500/10 text-orange-300 border border-orange-500/20 truncate max-w-[130px]" title={job.subReason || "Post-parse rejection"}>
                          Parsed Reject
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-rose-500/10 text-rose-300 border border-rose-500/20 truncate max-w-[130px]" title={job.customFeedbackNote || job.subReason || "Soft-deleted"}>
                          {job.subReason ? job.subReason.replace(/_/g, ' ') : "Rejected"}
                        </span>
                      )}

                      <button
                        onClick={(e) => handleRestoreJob(job, e)}
                        className="px-3 py-1.5 rounded-xl bg-emerald-950/80 hover:bg-emerald-900 text-emerald-300 border border-emerald-800 font-semibold text-xs flex items-center gap-1.5 transition-all shadow-md shadow-emerald-950/20 active:scale-95 shrink-0 cursor-pointer"
                        title="Restore this job back to your active feed"
                      >
                        <RotateCcw size={13} />
                        Restore
                      </button>
                    </div>
                  )}
                </div>
                {viewMode === "active" && refUrl && <RecruiterFinder jobRef={refUrl} />}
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
                  <JobStatusBadge status={selectedJob.Status} />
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
                <span
                  className="font-mono font-bold text-sm"
                  style={{ color: getScoreColor(selectedJob.Score || 0) }}
                >
                  {selectedJob.Score || 0}%
                </span>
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

      {/* Soft-Delete & AI Feedback Categorization Modal */}
      {jobToDelete && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-200"
          onClick={() => !isDeleting && setJobToDelete(null)}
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
                  Soft-Delete & Categorize Job
                </h3>
                <p className="text-xs text-slate-400 mt-0.5 leading-relaxed">
                  This job will be hidden from your qualified feed and archived. Select a reason below to improve future AI matching rules.
                </p>
              </div>
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => setJobToDelete(null)}
                className="text-slate-500 hover:text-slate-300 transition-colors p-1 rounded-lg cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            {/* Target Job Info Card */}
            <div className="bg-slate-950/80 border border-slate-800/80 rounded-xl p-3 space-y-1">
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

            {/* 1-Click Preset Reason Badges */}
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-300 flex items-center justify-between">
                <span>Why are you removing this?</span>
                <span className="text-[10px] text-indigo-400 font-mono">1-Click Feedback</span>
              </label>
              <div className="grid grid-cols-2 gap-2">
                {DELETION_REASONS.map((r) => {
                  const isSelected = selectedSubReason === r.id;
                  return (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => setSelectedSubReason(r.id)}
                      className={`p-2 rounded-xl text-left border transition-all cursor-pointer ${isSelected
                        ? "bg-indigo-950/80 border-indigo-500 text-white shadow-sm shadow-indigo-500/20"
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
                <span>Custom feedback note</span>
                <span className="text-slate-500 text-[10px]">(Optional - parsed for AI rules)</span>
              </label>
              <input
                type="text"
                value={customNote}
                onChange={(e) => setCustomNote(e.target.value)}
                placeholder="e.g. Wants 5+ years Angular or non-remote daily commute..."
                className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-xl text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
              />
            </div>

            {/* Actions */}
            <div className="flex items-center justify-between pt-2 border-t border-slate-800/60">
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => setJobToDelete(null)}
                className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl text-xs font-semibold transition-colors disabled:opacity-50 cursor-pointer"
              >
                Cancel
              </button>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={isDeleting}
                  onClick={() => confirmDeleteJob(true)}
                  className="px-3 py-2 bg-rose-950/60 hover:bg-rose-900/80 text-rose-300 hover:text-white border border-rose-800/60 hover:border-rose-600 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-all shadow-sm disabled:opacity-50 cursor-pointer"
                  title="Permanently remove from database and file storage"
                >
                  {isDeleting ? (
                    <Loader2 size={13} className="animate-spin" />
                  ) : (
                    <Trash2 size={13} className="text-rose-400" />
                  )}
                  <span>Delete Permanently</span>
                </button>

                <button
                  type="button"
                  disabled={isDeleting}
                  onClick={() => confirmDeleteJob(false)}
                  className="px-4 py-2 bg-rose-600 hover:bg-rose-500 active:bg-rose-700 text-white rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-all shadow-lg shadow-rose-600/20 disabled:opacity-50 cursor-pointer"
                >
                  {isDeleting ? (
                    <>
                      <Loader2 size={14} className="animate-spin" />
                      Hiding...
                    </>
                  ) : (
                    <>
                      <Archive size={14} />
                      Soft-Delete & Hide
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Scraped Data Cleanup Modal */}
      {isCleanupModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-200"
          onClick={() => !isCleaningUp && setIsCleanupModalOpen(false)}
        >
          <div
            className="bg-slate-900 border border-slate-800 rounded-2xl max-w-xl w-full p-6 shadow-2xl space-y-5 text-left relative max-h-[90vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="flex items-start gap-4">
              <div className="w-11 h-11 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-400 flex items-center justify-center shrink-0">
                <Trash2 size={22} />
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2">
                  <h3 className="text-base font-bold text-slate-100 leading-snug">
                    Scraped Data Cleanup
                  </h3>
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-indigo-500/10 text-indigo-400 border border-indigo-500/20">
                    Unprocessed Jobs
                  </span>
                </div>
                <p className="text-xs text-slate-400 mt-0.5 leading-relaxed">
                  Bulk clean or purge scraped job postings that have not been applied to or processed for outreach.
                </p>
              </div>
              <button
                type="button"
                disabled={isCleaningUp}
                onClick={() => setIsCleanupModalOpen(false)}
                className="text-slate-500 hover:text-slate-300 transition-colors p-1 rounded-lg cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            {/* Target Filter Banner */}
            <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3 flex items-center justify-between text-xs">
              <div className="flex items-center gap-2 text-slate-300">
                <Sparkles size={15} className="text-indigo-400 shrink-0" />
                <span>Target: <strong>Unprocessed Scraped Data</strong> (Filtered/Scraped, no outreach sent)</span>
              </div>
              <div className="flex items-center bg-slate-900 border border-slate-800 rounded-lg p-0.5 text-[11px]">
                <button
                  type="button"
                  onClick={() => setCleanupTarget("unprocessed")}
                  className={`px-2 py-0.5 rounded-md font-medium transition-all ${cleanupTarget === "unprocessed"
                    ? "bg-indigo-600 text-white"
                    : "text-slate-400 hover:text-slate-200"
                    }`}
                >
                  Unprocessed Only
                </button>
                <button
                  type="button"
                  onClick={() => setCleanupTarget("all")}
                  className={`px-2 py-0.5 rounded-md font-medium transition-all ${cleanupTarget === "all"
                    ? "bg-indigo-600 text-white"
                    : "text-slate-400 hover:text-slate-200"
                    }`}
                >
                  All Scraped
                </button>
              </div>
            </div>

            {/* Step 1: Date Range / Scope */}
            <div className="space-y-2">
              <label className="text-xs font-semibold text-slate-300 flex items-center gap-1.5">
                <Calendar size={13} className="text-indigo-400" />
                <span>1. Select Date Scope</span>
              </label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setCleanupDateRange("all")}
                  className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${cleanupDateRange === "all"
                    ? "bg-indigo-950/40 border-indigo-500 text-white shadow-sm shadow-indigo-500/10"
                    : "bg-slate-950/40 border-slate-800 text-slate-400 hover:text-slate-200 hover:border-slate-700"
                    }`}
                >
                  <div className="font-semibold text-xs text-slate-200">All Records</div>
                  <div className="text-[11px] text-slate-500 mt-0.5">Clean matching data across all dates</div>
                </button>
                <button
                  type="button"
                  onClick={() => setCleanupDateRange("range")}
                  className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${cleanupDateRange === "range"
                    ? "bg-indigo-950/40 border-indigo-500 text-white shadow-sm shadow-indigo-500/10"
                    : "bg-slate-950/40 border-slate-800 text-slate-400 hover:text-slate-200 hover:border-slate-700"
                    }`}
                >
                  <div className="font-semibold text-xs text-slate-200">Date Range</div>
                  <div className="text-[11px] text-slate-500 mt-0.5">Filter by specific start & end dates</div>
                </button>
              </div>

              {/* Range Picker Inputs (Revealed when Date Range is selected) */}
              {cleanupDateRange === "range" && (
                <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-3 space-y-2.5 animate-in fade-in duration-150">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-slate-400">Date reference:</span>
                    <div className="flex items-center bg-slate-900 border border-slate-800 rounded-lg p-0.5 text-[10px]">
                      <button
                        type="button"
                        onClick={() => setCleanupDateField("scraped")}
                        className={`px-2 py-0.5 rounded-md font-medium ${cleanupDateField === "scraped"
                          ? "bg-indigo-600 text-white"
                          : "text-slate-400 hover:text-slate-200"
                          }`}
                      >
                        Scraped Date
                      </button>
                      <button
                        type="button"
                        onClick={() => setCleanupDateField("posted")}
                        className={`px-2 py-0.5 rounded-md font-medium ${cleanupDateField === "posted"
                          ? "bg-indigo-600 text-white"
                          : "text-slate-400 hover:text-slate-200"
                          }`}
                      >
                        Posted Date
                      </button>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <span className="text-[10px] text-slate-500 block mb-1">From Date</span>
                      <input
                        type="date"
                        value={cleanupStartDate}
                        onChange={(e) => setCleanupStartDate(e.target.value)}
                        className="w-full px-2.5 py-1.5 bg-slate-900 border border-slate-800 rounded-lg text-xs text-slate-200 focus:outline-none focus:ring-1 focus:ring-indigo-500 [color-scheme:dark]"
                      />
                    </div>
                    <div>
                      <span className="text-[10px] text-slate-500 block mb-1">To Date</span>
                      <input
                        type="date"
                        value={cleanupEndDate}
                        onChange={(e) => setCleanupEndDate(e.target.value)}
                        className="w-full px-2.5 py-1.5 bg-slate-900 border border-slate-800 rounded-lg text-xs text-slate-200 focus:outline-none focus:ring-1 focus:ring-indigo-500 [color-scheme:dark]"
                      />
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Step 2: Choose Deletion Mode */}
            <div className="space-y-2">
              <label className="text-xs font-semibold text-slate-300 flex items-center gap-1.5">
                <SlidersHorizontal size={13} className="text-indigo-400" />
                <span>2. Choose Deletion Mode</span>
              </label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setCleanupDeleteType("soft")}
                  className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${cleanupDeleteType === "soft"
                    ? "bg-amber-950/30 border-amber-500/80 text-white shadow-sm shadow-amber-500/10"
                    : "bg-slate-950/40 border-slate-800 text-slate-400 hover:text-slate-200 hover:border-slate-700"
                    }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-xs text-slate-200 flex items-center gap-1.5">
                      <Archive size={13} className="text-amber-400" />
                      Soft Delete (Archive)
                    </span>
                    <span className="text-[9px] px-1.5 py-0.5 rounded bg-amber-500/10 text-amber-400 border border-amber-500/20 font-medium">
                      Reversible
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-400 mt-1.5 leading-snug">
                    Hides jobs from active feed and marks them as archived. Can be restored anytime from the Archive tab.
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setCleanupDeleteType("permanent")}
                  className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${cleanupDeleteType === "permanent"
                    ? "bg-rose-950/40 border-rose-500 text-white shadow-sm shadow-rose-500/10"
                    : "bg-slate-950/40 border-slate-800 text-slate-400 hover:text-slate-200 hover:border-slate-700"
                    }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-xs text-slate-200 flex items-center gap-1.5">
                      <Trash2 size={13} className="text-rose-400" />
                      Permanent Delete
                    </span>
                    <span className="text-[9px] px-1.5 py-0.5 rounded bg-rose-500/10 text-rose-400 border border-rose-500/20 font-medium">
                      Irreversible
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-400 mt-1.5 leading-snug">
                    Completely purges records from database and local storage. Cannot be restored.
                  </div>
                </button>
              </div>
            </div>

            {/* Step 3: Extra Section when Permanent Delete is selected */}
            {cleanupDeleteType === "permanent" && (
              <div className="bg-rose-950/20 border border-rose-500/30 rounded-xl p-3.5 space-y-3 animate-in fade-in duration-150">
                <div className="flex items-center gap-2 text-xs font-semibold text-rose-300">
                  <AlertTriangle size={15} className="text-rose-400 shrink-0" />
                  <span>Permanent Purge Scope & Confirmation</span>
                </div>

                <div className="space-y-1.5">
                  <label className="text-[11px] font-medium text-slate-400 block">
                    Which records should be permanently deleted?
                  </label>
                  <div className="grid grid-cols-1 gap-1.5 text-xs">
                    <button
                      type="button"
                      onClick={() => setCleanupPermanentScope("active_only")}
                      className={`p-2.5 rounded-lg border text-left transition-all cursor-pointer flex items-start gap-2.5 ${cleanupPermanentScope === "active_only"
                        ? "bg-slate-900 border-rose-500/60 text-slate-200 shadow-sm"
                        : "bg-slate-950/40 border-slate-800/80 text-slate-400 hover:text-slate-300 hover:border-slate-700"
                        }`}
                    >
                      <input
                        type="radio"
                        checked={cleanupPermanentScope === "active_only"}
                        onChange={() => setCleanupPermanentScope("active_only")}
                        className="mt-0.5 text-rose-500 focus:ring-0"
                      />
                      <div>
                        <div className="font-semibold text-xs text-slate-200">
                          Active matching jobs only
                        </div>
                        <div className="text-[11px] text-slate-400 mt-0.5">
                          Purge jobs matching criteria that are currently showing. Leave previously archived jobs intact.
                        </div>
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => setCleanupPermanentScope("all_including_archived")}
                      className={`p-2.5 rounded-lg border text-left transition-all cursor-pointer flex items-start gap-2.5 ${cleanupPermanentScope === "all_including_archived"
                        ? "bg-slate-900 border-rose-500/60 text-slate-200 shadow-sm"
                        : "bg-slate-950/40 border-slate-800/80 text-slate-400 hover:text-slate-300 hover:border-slate-700"
                        }`}
                    >
                      <input
                        type="radio"
                        checked={cleanupPermanentScope === "all_including_archived"}
                        onChange={() => setCleanupPermanentScope("all_including_archived")}
                        className="mt-0.5 text-rose-500 focus:ring-0"
                      />
                      <div>
                        <div className="font-semibold text-xs text-slate-200">
                          ALL matching jobs (including previously soft-deleted/archived)
                        </div>
                        <div className="text-[11px] text-slate-400 mt-0.5">
                          Deep purge: erase active jobs AND any jobs previously soft-deleted that fall in this scope.
                        </div>
                      </div>
                    </button>
                  </div>
                </div>

                {/* Safety Confirmation Checkbox */}
                <label className="flex items-center gap-2 pt-2 border-t border-rose-500/20 text-xs text-slate-300 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={permanentConfirmed}
                    onChange={(e) => setPermanentConfirmed(e.target.checked)}
                    className="rounded border-slate-700 bg-slate-900 text-rose-600 focus:ring-0 w-3.5 h-3.5"
                  />
                  <span>I understand that permanent deletion is irreversible and cannot be undone.</span>
                </label>
              </div>
            )}

            {/* Modal Actions */}
            <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-800/60">
              <button
                type="button"
                disabled={isCleaningUp}
                onClick={() => setIsCleanupModalOpen(false)}
                className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl text-xs font-semibold transition-colors disabled:opacity-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isCleaningUp || (cleanupDeleteType === "permanent" && !permanentConfirmed)}
                onClick={handleExecuteCleanup}
                className={`px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-all shadow-lg disabled:opacity-50 cursor-pointer ${cleanupDeleteType === "permanent"
                  ? "bg-rose-600 hover:bg-rose-500 active:bg-rose-700 text-white shadow-rose-600/20"
                  : "bg-amber-600 hover:bg-amber-500 active:bg-amber-700 text-white shadow-amber-600/20"
                  }`}
              >
                {isCleaningUp ? (
                  <>
                    <Loader2 size={14} className="animate-spin" />
                    <span>Cleaning up...</span>
                  </>
                ) : cleanupDeleteType === "permanent" ? (
                  <>
                    <Trash2 size={14} />
                    <span>Execute Permanent Purge</span>
                  </>
                ) : (
                  <>
                    <Archive size={14} />
                    <span>Soft-Delete Matching Jobs</span>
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
