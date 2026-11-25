"use client";

import { useState, useEffect } from "react";
import PageHeader from "@/components/ui/PageHeader";
import {
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  Mail,
  UserCheck,
  Briefcase,
  Clock,
  X,
  Info,
  Activity,
  Filter,
  Tag,
  Search,
  RefreshCw,
  MessageSquare,
  ExternalLink
} from "lucide-react";
import Link from "next/link";
import toast from "react-hot-toast";
import {
  useGetActivitiesQuery,
  useLazyGetActivitySuggestionsQuery,
  useLazySearchActivitiesQuery,
} from "@/lib/store/api/activitiesApi";
import EmailThreadBadge from "@/components/ui/EmailThreadBadge";
import EmailThreadActionModal from "@/components/ui/EmailThreadActionModal";
import { SerializedEmailThread } from "@/app/lib/emailThreads";

function getActivityTags(act: any): { label: string; colorClass: string }[] {
  const tags: { label: string; colorClass: string }[] = [];
  const type = act.type || "";
  const meta = act.metadata || {};

  if (type === "EMAIL_SENT") {
    tags.push({ label: "OUTREACH_SENT", colorClass: "bg-emerald-500/10 text-emerald-400 border-emerald-500/20" });
    tags.push({ label: "SMTP_VERIFIED", colorClass: "bg-blue-500/10 text-blue-400 border-blue-500/20" });
    if (meta.company) {
      tags.push({ label: meta.company.toUpperCase(), colorClass: "bg-purple-500/10 text-purple-400 border-purple-500/20" });
    }
  } else if (type === "EMAIL_RECEIVED") {
    tags.push({ label: "REPLY_RECEIVED", colorClass: "bg-blue-500/10 text-blue-400 border-blue-500/20" });
    if (meta.intent) {
      const intentColors: Record<string, string> = {
        OFFER: "bg-emerald-500/10 text-emerald-400 border-emerald-500/20",
        INTERVIEW_INVITE: "bg-amber-500/10 text-amber-400 border-amber-500/20",
        REJECTION: "bg-rose-500/10 text-rose-400 border-rose-500/20",
        AUTO_REPLY: "bg-white/[0.05] text-slate-400 border-white/[0.08]"
      };
      tags.push({
        label: meta.intent.replace("_", " "),
        colorClass: intentColors[meta.intent] || "bg-indigo-500/10 text-indigo-300 border-indigo-500/20"
      });
    }
    if (meta.company) {
      tags.push({ label: meta.company.toUpperCase(), colorClass: "bg-purple-500/10 text-purple-400 border-purple-500/20" });
    }
  } else if (type === "HR_ENRICHED") {
    tags.push({ label: "HR_SCANNED", colorClass: "bg-indigo-500/10 text-indigo-300 border-indigo-500/20" });
    tags.push({ label: "CANARY_CHECKED", colorClass: "bg-blue-500/10 text-blue-400 border-blue-500/20" });
    tags.push({ label: "CATCH_ALL_TESTED", colorClass: "bg-amber-500/10 text-amber-300 border-amber-500/20" });
    if (meta.recordsCount) {
      tags.push({ label: `${meta.recordsCount} RECORDS`, colorClass: "bg-emerald-500/10 text-emerald-400 border-emerald-500/20" });
    }
  } else if (type === "JOB_SCRAPED") {
    tags.push({ label: "JOB_SCRAPED", colorClass: "bg-blue-500/10 text-blue-400 border-blue-500/20" });
    tags.push({ label: "INDEED_ACTIVE", colorClass: "bg-sky-500/10 text-sky-400 border-sky-500/20" });
    tags.push({ label: "RELATIONS_SYNCD", colorClass: "bg-purple-500/10 text-purple-400 border-purple-500/20" });
  } else {
    tags.push({ label: type, colorClass: "bg-white/[0.05] text-slate-300 border-white/[0.08]" });
  }

  if (Array.isArray(meta.tags)) {
    meta.tags.forEach((t: string) => {
      tags.push({ label: t.toUpperCase(), colorClass: "bg-white/[0.05] text-slate-300 border-white/[0.08]" });
    });
  }

  return tags;
}

export default function ActivityCalendarPage() {
  const [currentDate, setCurrentDate] = useState(new Date());
  const [selectedDateStr, setSelectedDateStr] = useState<string | null>(null);
  const [selectedDayActivities, setSelectedDayActivities] = useState<any[]>([]);
  const [filterType, setFilterType] = useState<string>("ALL");

  // Search and autocomplete suggestions state
  const [searchQuery, setSearchQuery] = useState("");
  const [suggestions, setSuggestions] = useState<any[]>([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [searchResults, setSearchResults] = useState<any[]>([]);
  const [hasSearched, setHasSearched] = useState(false);
  const [searchLoading, setSearchLoading] = useState(false);
  const [activeSearchTerm, setActiveSearchTerm] = useState("");
  const [syncingThreads, setSyncingThreads] = useState(false);
  const [modalThread, setModalThread] = useState<{ thread: SerializedEmailThread; mode: "reply" | "retry" } | null>(null);

  const year = currentDate.getFullYear();
  const month = currentDate.getMonth(); // 0-indexed
  const monthStr = `${year}-${String(month + 1).padStart(2, '0')}`;

  const { data: activitiesData, isFetching: loading, refetch } = useGetActivitiesQuery({ month: monthStr });
  const [triggerSuggestions] = useLazyGetActivitySuggestionsQuery();
  const [triggerSearch] = useLazySearchActivitiesQuery();

  const activitiesByDate = activitiesData?.activitiesByDate || {};

  // Fetch search suggestions with a 250ms debounce
  useEffect(() => {
    if (searchQuery.trim().length < 2) {
      setSuggestions([]);
      return;
    }

    const delayDebounceFn = setTimeout(async () => {
      try {
        const data = await triggerSuggestions(searchQuery).unwrap();
        if (data.suggestions) {
          setSuggestions(data.suggestions);
        }
      } catch (err) {
        console.error("Error fetching suggestions:", err);
      }
    }, 250);

    return () => clearTimeout(delayDebounceFn);
  }, [searchQuery, triggerSuggestions]);

  const handleSearch = async (term: string) => {
    if (!term.trim()) return;
    setSearchLoading(true);
    setShowSuggestions(false);
    try {
      const data = await triggerSearch(term).unwrap();
      if (data.activities) {
        setSearchResults(data.activities);
        setHasSearched(true);
        setActiveSearchTerm(term);
      }
    } catch (err) {
      console.error("Error searching activities:", err);
    } finally {
      setSearchLoading(false);
    }
  };

  const handleClearSearch = () => {
    setSearchQuery("");
    setSuggestions([]);
    setSearchResults([]);
    setHasSearched(false);
    setActiveSearchTerm("");
  };

  const handleSyncEmailThreads = async () => {
    setSyncingThreads(true);
    try {
      const res = await fetch("/api/email/threads", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "sync" }),
      });
      const json = await res.json();
      if (res.ok && json.success) {
        toast.success(`Synced! ${json.processed ?? 0} reply(s), ${json.silentFailedMarked ?? 0} silent fail(s).`);
        refetch();
      } else {
        toast.error(json.error || "Sync failed");
      }
    } catch {
      toast.error("Failed to sync email threads");
    } finally {
      setSyncingThreads(false);
    }
  };

  const prevMonth = () => {
    setCurrentDate(new Date(year, month - 1, 1));
  };

  const nextMonth = () => {
    setCurrentDate(new Date(year, month + 1, 1));
  };

  const todayMonth = () => {
    setCurrentDate(new Date());
  };

  // Days in Month math
  const firstDayIndex = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const monthNames = [
    "January", "February", "March", "April", "May", "June",
    "July", "August", "September", "October", "November", "December"
  ];

  const handleDateClick = (dateStr: string) => {
    setSelectedDateStr(dateStr);
    setSelectedDayActivities(activitiesByDate[dateStr] || []);
  };

  const formatTime = (ts: string) => {
    if (!ts) return "";
    const d = new Date(ts);
    return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  };

  const todayStr = new Date().toISOString().split('T')[0];

  // Calculate Monthly Totals
  let totalEmailsMonth = 0;
  let totalEnrichedMonth = 0;
  let totalJobsMonth = 0;
  let totalRepliesMonth = 0;
  let activeDaysCount = 0;

  Object.entries(activitiesByDate).forEach(([, list]) => {
    if (list && list.length > 0) {
      activeDaysCount++;
      list.forEach(act => {
        if (act.type === "EMAIL_SENT") totalEmailsMonth++;
        if (act.type === "EMAIL_RECEIVED" || act.type === "REPLY_RECEIVED") totalRepliesMonth++;
        if (act.type === "HR_ENRICHED") totalEnrichedMonth++;
        if (act.type === "JOB_SCRAPED") totalJobsMonth++;
      });
    }
  });

  if (totalJobsMonth === 0 && activitiesData?.jobsScrapedFallbackCount) {
    totalJobsMonth = activitiesData.jobsScrapedFallbackCount;
  }

  return (
    <div className="min-h-screen bg-[#0d0f15] text-slate-100 font-sans antialiased">
      <PageHeader
        title="Activity & Outreach Calendar"
        icon={CalendarIcon}
        description="Track email outreach, job scraping runs, and HR enrichment activities by date."
        badge={
          loading ? (
            <span className="inline-block w-2 h-2 rounded-full bg-blue-500 animate-ping" />
          ) : undefined
        }
        actions={
          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={handleSyncEmailThreads}
              disabled={syncingThreads}
              className="px-3 py-1.5 rounded-lg bg-[#141720] hover:bg-white/[0.06] border border-white/[0.08] text-slate-200 text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
            >
              <RefreshCw size={13} className={syncingThreads ? "animate-spin text-blue-400" : "text-blue-400"} />
              <span>{syncingThreads ? "Syncing..." : "Sync Threads"}</span>
            </button>
            <button
              type="button"
              onClick={todayMonth}
              className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium transition-colors cursor-pointer"
            >
              Today
            </button>
            <div className="flex items-center bg-[#141720] rounded-lg border border-white/[0.08] p-0.5">
              <button
                type="button"
                onClick={prevMonth}
                title="Previous Month"
                className="p-1.5 rounded-md hover:bg-white/[0.08] text-slate-400 hover:text-white transition-colors cursor-pointer"
              >
                <ChevronLeft size={16} />
              </button>
              <span className="px-3 font-semibold text-slate-200 text-xs tracking-wide select-none min-w-[130px] text-center">
                {monthNames[month]} {year}
              </span>
              <button
                type="button"
                onClick={nextMonth}
                title="Next Month"
                className="p-1.5 rounded-md hover:bg-white/[0.08] text-slate-400 hover:text-white transition-colors cursor-pointer"
              >
                <ChevronRight size={16} />
              </button>
            </div>
          </div>
        }
      />

      <div className="max-w-7xl mx-auto space-y-5 p-4 sm:p-6 lg:p-8">
        {/* Search Bar Row */}
        <div className="relative max-w-xl mx-auto w-full">
          <div className="relative flex items-center bg-[#141720] border border-white/[0.08] hover:border-white/[0.14] focus-within:border-blue-500/80 rounded-lg px-3 py-1.5 transition-colors">
            <Search className="w-4 h-4 text-slate-400 mr-2.5 shrink-0" />
            <input
              type="text"
              placeholder="Search by company, HR email, job title or activity..."
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setShowSuggestions(true);
              }}
              onFocus={() => setShowSuggestions(true)}
              onBlur={() => setTimeout(() => setShowSuggestions(false), 200)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  handleSearch(searchQuery);
                }
              }}
              className="w-full bg-transparent text-slate-100 placeholder-slate-500 text-xs focus:outline-none py-1"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={handleClearSearch}
                className="p-1 rounded hover:bg-white/[0.08] text-slate-400 hover:text-white transition-colors mr-1 cursor-pointer"
                title="Clear search"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
            <button
              type="button"
              onClick={() => handleSearch(searchQuery)}
              className="px-3 py-1 rounded-md bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium transition-colors shrink-0 cursor-pointer"
            >
              Search
            </button>
          </div>

          {/* Suggestions Dropdown */}
          {showSuggestions && suggestions.length > 0 && (
            <div className="absolute top-full left-0 right-0 mt-1.5 bg-[#141720] border border-white/[0.08] rounded-lg shadow-xl overflow-hidden z-50 divide-y divide-white/[0.04]">
              {suggestions.map((suggestion, idx) => (
                <div
                  key={idx}
                  onClick={() => {
                    setSearchQuery(suggestion.text);
                    handleSearch(suggestion.text);
                  }}
                  className="px-3 py-2.5 hover:bg-white/[0.04] text-slate-200 cursor-pointer flex items-center justify-between text-xs transition-colors"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className={`px-1.5 py-0.5 rounded font-mono font-medium text-[9px] uppercase tracking-wider shrink-0 border ${suggestion.type === 'company'
                          ? 'bg-purple-500/10 text-purple-400 border-purple-500/20'
                          : suggestion.type === 'jobTitle'
                            ? 'bg-blue-500/10 text-blue-400 border-blue-500/20'
                            : suggestion.type === 'recipientEmail'
                              ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20'
                              : suggestion.type === 'tag'
                                ? 'bg-white/[0.05] text-slate-300 border-white/[0.08]'
                                : 'bg-indigo-500/10 text-indigo-300 border-indigo-500/20'
                        }`}
                    >
                      {suggestion.type === 'recipientEmail'
                        ? 'Email'
                        : suggestion.type === 'jobTitle'
                          ? 'Job'
                          : suggestion.type}
                    </span>
                    <span className="font-medium text-slate-200 truncate">
                      {suggestion.text}
                    </span>
                  </div>
                  <ChevronRight size={13} className="text-slate-500 shrink-0 ml-2" />
                </div>
              ))}
            </div>
          )}
        </div>

        {/* 5 Metric Summary Cards */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
          <div className="bg-[#141720] border border-white/[0.08] rounded-xl p-3.5 flex items-center justify-between shadow-sm">
            <div>
              <p className="text-[10px] font-semibold text-slate-400 uppercase tracking-wide">Emails Sent</p>
              <h3 className="text-xl font-bold text-emerald-400 mt-0.5">{totalEmailsMonth}</h3>
              <p className="text-[10px] text-slate-500 mt-0.5">This month</p>
            </div>
            <div className="w-8 h-8 rounded-lg bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 flex items-center justify-center shrink-0">
              <Mail size={16} />
            </div>
          </div>

          <div className="bg-[#141720] border border-white/[0.08] rounded-xl p-3.5 flex items-center justify-between shadow-sm">
            <div>
              <p className="text-[10px] font-semibold text-slate-400 uppercase tracking-wide">Replies Received</p>
              <h3 className="text-xl font-bold text-blue-400 mt-0.5">{totalRepliesMonth}</h3>
              <p className="text-[10px] text-slate-500 mt-0.5">This month</p>
            </div>
            <div className="w-8 h-8 rounded-lg bg-blue-500/10 border border-blue-500/20 text-blue-400 flex items-center justify-center shrink-0">
              <Mail size={16} />
            </div>
          </div>

          <div className="bg-[#141720] border border-white/[0.08] rounded-xl p-3.5 flex items-center justify-between shadow-sm">
            <div>
              <p className="text-[10px] font-semibold text-slate-400 uppercase tracking-wide">HR Enriched</p>
              <h3 className="text-xl font-bold text-indigo-300 mt-0.5">{totalEnrichedMonth}</h3>
              <p className="text-[10px] text-slate-500 mt-0.5">This month</p>
            </div>
            <div className="w-8 h-8 rounded-lg bg-indigo-500/10 border border-indigo-500/20 text-indigo-300 flex items-center justify-center shrink-0">
              <UserCheck size={16} />
            </div>
          </div>

          <div className="bg-[#141720] border border-white/[0.08] rounded-xl p-3.5 flex items-center justify-between shadow-sm">
            <div>
              <p className="text-[10px] font-semibold text-slate-400 uppercase tracking-wide">Jobs Scraped</p>
              <h3 className="text-xl font-bold text-blue-400 mt-0.5">{totalJobsMonth}</h3>
              <p className="text-[10px] text-slate-500 mt-0.5">This month</p>
            </div>
            <div className="w-8 h-8 rounded-lg bg-blue-500/10 border border-blue-500/20 text-blue-400 flex items-center justify-center shrink-0">
              <Briefcase size={16} />
            </div>
          </div>

          <div className="bg-[#141720] border border-white/[0.08] rounded-xl p-3.5 flex items-center justify-between shadow-sm col-span-2 sm:col-span-1">
            <div>
              <p className="text-[10px] font-semibold text-slate-400 uppercase tracking-wide">Active Days</p>
              <h3 className="text-xl font-bold text-purple-400 mt-0.5">{activeDaysCount}</h3>
              <p className="text-[10px] text-slate-500 mt-0.5">With activity</p>
            </div>
            <div className="w-8 h-8 rounded-lg bg-purple-500/10 border border-purple-500/20 text-purple-400 flex items-center justify-center shrink-0">
              <Activity size={16} />
            </div>
          </div>
        </div>

        {hasSearched ? (
          <div className="bg-[#141720] border border-white/[0.08] rounded-xl p-5 shadow-sm space-y-4">
            <div className="flex items-center justify-between border-b border-white/[0.06] pb-3">
              <div className="space-y-0.5">
                <h2 className="text-sm font-semibold text-slate-100 flex items-center gap-2">
                  <span>Search Results</span>
                  <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-white/[0.05] border border-white/[0.08] text-slate-400 font-normal">
                    {searchResults.length} {searchResults.length === 1 ? 'match' : 'matches'} for "{activeSearchTerm}"
                  </span>
                </h2>
                <p className="text-xs text-slate-400">
                  Matches across activity logs, outreach emails, jobs and HR enrichments.
                </p>
              </div>

              <button
                type="button"
                onClick={handleClearSearch}
                className="px-3 py-1.5 rounded-lg border border-white/[0.08] bg-white/[0.05] hover:bg-white/[0.08] text-slate-200 text-xs font-medium transition-colors flex items-center gap-1.5 cursor-pointer"
              >
                <ChevronLeft size={13} />
                <span>Back to Calendar</span>
              </button>
            </div>

            {searchLoading ? (
              <div className="text-center py-16 space-y-3">
                <span className="inline-block w-6 h-6 rounded-full border-2 border-blue-500/20 border-t-blue-500 animate-spin" />
                <p className="text-xs text-slate-400">Searching activity records...</p>
              </div>
            ) : searchResults.length > 0 ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 max-h-[560px] overflow-y-auto pr-1">
                {searchResults.map((act, i) => (
                  <div
                    key={i}
                    onClick={() => {
                      setSelectedDateStr(act.date_str || new Date(act.timestamp).toISOString().split('T')[0]);
                      setSelectedDayActivities([act]);
                    }}
                    className="bg-[#0d1017] hover:bg-[#0d1017]/90 border border-white/[0.06] hover:border-white/[0.12] rounded-lg p-3.5 space-y-2.5 cursor-pointer transition-colors"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-[10px] font-medium border ${act.type === "EMAIL_SENT"
                            ? "bg-emerald-500/10 text-emerald-400 border-emerald-500/20"
                            : act.type === "EMAIL_RECEIVED"
                              ? "bg-blue-500/10 text-blue-400 border-blue-500/20"
                              : act.type === "HR_ENRICHED"
                                ? "bg-indigo-500/10 text-indigo-300 border-indigo-500/20"
                                : "bg-white/[0.05] text-slate-400 border-white/[0.08]"
                          }`}
                      >
                        {(act.type === "EMAIL_SENT" || act.type === "EMAIL_RECEIVED") && <Mail size={10} />}
                        {act.type === "HR_ENRICHED" && <UserCheck size={10} />}
                        {act.type === "JOB_SCRAPED" && <Briefcase size={10} />}
                        <span>{act.type}</span>
                      </span>

                      <span className="text-[10px] font-mono text-slate-400 flex items-center gap-1">
                        <CalendarIcon size={10} />
                        {act.date_str || new Date(act.timestamp).toISOString().split('T')[0]} @ {formatTime(act.timestamp)}
                      </span>
                    </div>

                    <h3 className="font-semibold text-slate-100 text-xs line-clamp-1">{act.title}</h3>
                    <p className="text-[11px] text-slate-300 leading-relaxed line-clamp-2">{act.description}</p>
                    {act.emailThread && (
                      <div className="pt-1">
                        <EmailThreadBadge thread={act.emailThread} compact />
                      </div>
                    )}

                    {/* Tags */}
                    <div className="flex flex-wrap gap-1 pt-2 border-t border-white/[0.04]">
                      {getActivityTags(act).slice(0, 3).map((t, tidx) => (
                        <span
                          key={tidx}
                          className={`px-1.5 py-0.5 rounded text-[9px] font-mono font-medium border inline-flex items-center gap-1 ${t.colorClass}`}
                        >
                          {t.label}
                        </span>
                      ))}
                      {getActivityTags(act).length > 3 && (
                        <span className="px-1.5 py-0.5 rounded text-[9px] font-mono bg-white/[0.05] border border-white/[0.08] text-slate-400">
                          +{getActivityTags(act).length - 3} more
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="text-center py-16 text-slate-400 text-xs space-y-2">
                <div className="w-9 h-9 rounded-lg bg-white/[0.04] text-slate-500 flex items-center justify-center mx-auto border border-white/[0.06]">
                  <Info size={16} />
                </div>
                <p className="font-medium text-slate-300">No matching activities found.</p>
                <p className="text-slate-500 text-[11px]">Check spelling or try a broader search term.</p>
              </div>
            )}
          </div>
        ) : (
          <>
            {/* Legend & Filter Bar */}
            <div className="bg-[#141720] border border-white/[0.08] p-3 rounded-xl flex flex-wrap items-center justify-between gap-3 text-xs text-slate-300 shadow-sm">
              <div className="flex flex-wrap items-center gap-4 text-[11px]">
                <span className="font-semibold text-slate-200 uppercase tracking-wide text-[10px]">Legend:</span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-emerald-400" />
                  <span>Email Sent</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-blue-400" />
                  <span>Reply Received</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-indigo-400" />
                  <span>HR Enriched</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-slate-400" />
                  <span>Job Scraped</span>
                </span>
              </div>

              {/* Filter Segmented Control */}
              <div className="inline-flex items-center gap-1 bg-[#0d1017] p-1 rounded-lg border border-white/[0.06] flex-wrap">
                <Filter size={11} className="text-slate-500 ml-1.5 mr-0.5" />
                {["ALL", "EMAIL_SENT", "EMAIL_RECEIVED", "FAILED_EMAIL", "HR_ENRICHED", "JOB_SCRAPED"].map((type) => (
                  <button
                    key={type}
                    type="button"
                    onClick={() => setFilterType(type)}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors cursor-pointer ${filterType === type
                        ? "bg-blue-600 text-white shadow-sm"
                        : "text-slate-400 hover:text-slate-200"
                      }`}
                  >
                    {type === "ALL" ? "All Types" : type === "FAILED_EMAIL" ? "Failed / Bounced" : type.replace("_", " ")}
                  </button>
                ))}
              </div>
            </div>

            {/* Calendar Grid Container */}
            <div className="bg-[#141720] border border-white/[0.08] rounded-xl p-4 shadow-sm space-y-3">
              {/* Day Headers */}
              <div className="grid grid-cols-7 gap-2 text-center text-[11px] font-semibold uppercase tracking-wider text-slate-400 pb-2 border-b border-white/[0.06]">
                <div>Sun</div>
                <div>Mon</div>
                <div>Tue</div>
                <div>Wed</div>
                <div>Thu</div>
                <div>Fri</div>
                <div>Sat</div>
              </div>

              {/* Day Grid Cells */}
              <div className="grid grid-cols-7 gap-2">
                {/* Empty slots for month offset */}
                {Array.from({ length: firstDayIndex }).map((_, i) => (
                  <div
                    key={`empty-${i}`}
                    className="min-h-[105px] rounded-lg bg-transparent border border-white/[0.02] select-none"
                  />
                ))}

                {/* Month Days */}
                {Array.from({ length: daysInMonth }).map((_, i) => {
                  const dayNum = i + 1;
                  const dateStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(dayNum).padStart(2, '0')}`;
                  const rawActivities = activitiesByDate[dateStr] || [];
                  const dayActivities =
                    filterType === "ALL"
                      ? rawActivities
                      : filterType === "FAILED_EMAIL"
                      ? rawActivities.filter(
                          (a) =>
                            a.emailThread?.status === "bounced" ||
                            a.emailThread?.status === "silent_failed" ||
                            a.metadata?.intent === "BOUNCE"
                        )
                      : rawActivities.filter(a => a.type === filterType);

                  const isToday = dateStr === todayStr;
                  const isSelected = dateStr === selectedDateStr;

                  const emailsCount = dayActivities.filter(a => a.type === "EMAIL_SENT").length;
                  const repliesCount = dayActivities.filter(a => a.type === "EMAIL_RECEIVED").length;
                  const enrichedCount = dayActivities.filter(a => a.type === "HR_ENRICHED").length;
                  const jobsCount = dayActivities.filter(a => a.type === "JOB_SCRAPED").length;

                  return (
                    <div
                      key={dayNum}
                      onClick={() => handleDateClick(dateStr)}
                      className={`min-h-[105px] p-2 rounded-lg border transition-colors cursor-pointer flex flex-col justify-between relative overflow-hidden group ${isSelected
                          ? "bg-blue-950/40 border-blue-500 ring-1 ring-blue-500/50"
                          : isToday
                            ? "bg-blue-600/10 border-blue-500/40 hover:border-blue-500/60"
                            : "bg-[#0d1017]/60 hover:bg-[#0d1017] border-white/[0.06] hover:border-white/[0.14]"
                        }`}
                    >
                      {/* Top Bar inside day card */}
                      <div className="flex items-center justify-between">
                        <span
                          className={`text-xs font-mono font-semibold ${isToday
                              ? "w-5 h-5 rounded bg-blue-600 text-white flex items-center justify-center font-bold text-[11px]"
                              : "text-slate-300 group-hover:text-white"
                            }`}
                        >
                          {dayNum}
                        </span>

                        {dayActivities.length > 0 && (
                          <span className="text-[10px] font-mono px-1.5 py-0.2 rounded bg-white/[0.05] text-slate-400 border border-white/[0.08] font-medium">
                            {dayActivities.length}
                          </span>
                        )}
                      </div>

                      {/* Activity Chip Pills */}
                      <div className="space-y-1 my-1.5">
                        {emailsCount > 0 && (
                          <div className="flex items-center gap-1 bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 px-1.5 py-0.5 rounded text-[10px] font-medium truncate">
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0" />
                            <span className="truncate">{emailsCount} Sent</span>
                          </div>
                        )}
                        {repliesCount > 0 && (
                          <div className="flex items-center gap-1 bg-blue-500/10 border border-blue-500/20 text-blue-400 px-1.5 py-0.5 rounded text-[10px] font-medium truncate">
                            <span className="w-1.5 h-1.5 rounded-full bg-blue-400 shrink-0" />
                            <span className="truncate">{repliesCount} Reply</span>
                          </div>
                        )}
                        {enrichedCount > 0 && (
                          <div className="flex items-center gap-1 bg-indigo-500/10 border border-indigo-500/20 text-indigo-300 px-1.5 py-0.5 rounded text-[10px] font-medium truncate">
                            <span className="w-1.5 h-1.5 rounded-full bg-indigo-400 shrink-0" />
                            <span className="truncate">{enrichedCount} Enriched</span>
                          </div>
                        )}
                        {jobsCount > 0 && (
                          <div className="flex items-center gap-1 bg-white/[0.04] border border-white/[0.08] text-slate-300 px-1.5 py-0.5 rounded text-[10px] font-medium truncate">
                            <span className="w-1.5 h-1.5 rounded-full bg-slate-400 shrink-0" />
                            <span className="truncate">{jobsCount} Scraped</span>
                          </div>
                        )}
                      </div>

                      {/* Bottom date string hint */}
                      <div className="text-[9px] text-slate-500 font-mono tracking-tight">
                        {dateStr}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </>
        )}
      </div>

      {/* Side Sheet / Activity Details Drawer */}
      {selectedDateStr && (
        <div className="fixed inset-0 z-50 flex items-center justify-end bg-black/60 backdrop-blur-sm animate-fadeIn">
          <div className="bg-[#141720] border-l border-white/[0.08] w-full max-w-md sm:max-w-lg h-full p-5 shadow-2xl flex flex-col justify-between text-slate-100 overflow-hidden">
            <div className="space-y-5 flex-1 overflow-y-auto pr-1">
              {/* Sheet Header */}
              <div className="flex items-center justify-between border-b border-white/[0.06] pb-3.5 sticky top-0 bg-[#141720] z-10">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-lg bg-blue-500/10 border border-blue-500/20 text-blue-400 flex items-center justify-center shrink-0">
                    <CalendarIcon size={16} />
                  </div>
                  <div>
                    <h3 className="text-sm font-semibold text-slate-100">Activity Breakdown</h3>
                    <p className="text-[11px] text-slate-400 font-mono mt-0.5">
                      Date: <span className="text-blue-400 font-medium">{selectedDateStr}</span>
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setSelectedDateStr(null)}
                  title="Close Side Sheet"
                  className="p-1.5 rounded-lg hover:bg-white/[0.08] text-slate-400 hover:text-white transition-colors cursor-pointer"
                >
                  <X size={16} />
                </button>
              </div>

              {/* Activity Timeline List */}
              <div className="space-y-3">
                {selectedDayActivities.length > 0 ? (
                  selectedDayActivities.map((act, i) => (
                    <div
                      key={i}
                      className="bg-[#0d1017] border border-white/[0.06] rounded-lg p-3.5 space-y-2.5 hover:border-white/[0.12] transition-colors"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-[10px] font-medium border ${act.type === "EMAIL_SENT"
                              ? "bg-emerald-500/10 text-emerald-400 border-emerald-500/20"
                              : act.type === "EMAIL_RECEIVED"
                                ? "bg-blue-500/10 text-blue-400 border-blue-500/20"
                                : act.type === "HR_ENRICHED"
                                  ? "bg-indigo-500/10 text-indigo-300 border-indigo-500/20"
                                  : "bg-white/[0.05] text-slate-400 border-white/[0.08]"
                            }`}
                        >
                          {(act.type === "EMAIL_SENT" || act.type === "EMAIL_RECEIVED") && <Mail size={11} />}
                          {act.type === "HR_ENRICHED" && <UserCheck size={11} />}
                          {act.type === "JOB_SCRAPED" && <Briefcase size={11} />}
                          <span>{act.type}</span>
                        </span>

                        <span className="text-[11px] font-mono text-slate-400 flex items-center gap-1">
                          <Clock size={11} />
                          {formatTime(act.timestamp)}
                        </span>
                      </div>

                      <h4 className="font-semibold text-slate-100 text-xs">{act.title}</h4>
                      <p className="text-[11px] text-slate-300 leading-relaxed">{act.description}</p>

                      {act.emailThread && (
                        <div className="bg-[#141720] p-3 rounded-md border border-blue-500/20 space-y-2">
                          <div className="flex items-center justify-between gap-2 flex-wrap">
                            <EmailThreadBadge thread={act.emailThread} />
                            {(act.emailThread.jobId || act.metadata?.jobId) && (
                              <Link
                                href={`/jd-automation/history/${encodeURIComponent(act.emailThread.jobId || act.metadata.jobId)}`}
                                className="inline-flex items-center gap-1 text-[10px] font-mono text-blue-400 hover:text-blue-300"
                              >
                                <span>Open JD Thread</span>
                                <ExternalLink size={10} />
                              </Link>
                            )}
                          </div>
                          {act.emailThread.aiAnalysis?.summary && (
                            <p className="text-[11px] text-slate-200">{act.emailThread.aiAnalysis.summary}</p>
                          )}
                          {act.emailThread.aiAnalysis?.whatWorkedOrFailed && (
                            <p className="text-[10px] text-slate-400">{act.emailThread.aiAnalysis.whatWorkedOrFailed}</p>
                          )}
                          <div className="flex flex-wrap gap-2 pt-1">
                            <button
                              type="button"
                              onClick={() =>
                                setModalThread({
                                  thread: act.emailThread,
                                  mode: act.emailThread.status === "bounced" ? "retry" : "reply",
                                })
                              }
                              className="px-2.5 py-1 rounded-md bg-blue-600/20 hover:bg-blue-600/30 border border-blue-500/30 text-blue-300 text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer"
                            >
                              <MessageSquare size={11} />
                              <span>
                                {act.emailThread.status === "bounced"
                                  ? "Retry Alternate Email"
                                  : act.emailThread.status === "silent_failed"
                                  ? "Send Follow-up"
                                  : "Reply in Thread"}
                              </span>
                            </button>
                            {(act.emailThread.status === "bounced" || act.emailThread.status === "silent_failed") &&
                              act.emailThread.status !== "bounced" && (
                                <button
                                  type="button"
                                  onClick={() => setModalThread({ thread: act.emailThread, mode: "retry" })}
                                  className="px-2.5 py-1 rounded-md bg-amber-600/20 hover:bg-amber-600/30 border border-amber-500/30 text-amber-300 text-[11px] font-medium cursor-pointer"
                                >
                                  Try Alternate Email
                                </button>
                              )}
                          </div>
                        </div>
                      )}

                      {/* Metadata Property Box */}
                      {act.metadata && Object.keys(act.metadata).length > 0 && (
                        <div className="bg-[#141720] p-3 rounded-md border border-white/[0.06] text-xs space-y-1 font-mono text-slate-300">
                          {act.metadata.senderEmail && (
                            <p>
                              <span className="text-slate-500">Sender:</span>{" "}
                              <span className="text-blue-300">{act.metadata.senderEmail}</span>
                            </p>
                          )}
                          {act.metadata.recipientEmail && (
                            <p>
                              <span className="text-slate-500">Recipient:</span>{" "}
                              <span className="text-emerald-400">{act.metadata.recipientEmail}</span>
                            </p>
                          )}
                          {act.metadata.company && (
                            <p>
                              <span className="text-slate-500">Company:</span>{" "}
                              <span className="text-slate-200">{act.metadata.company}</span>
                            </p>
                          )}
                          {act.metadata.jobTitle && (
                            <p>
                              <span className="text-slate-500">Role:</span>{" "}
                              <span className="text-white">{act.metadata.jobTitle}</span>
                            </p>
                          )}
                          {act.metadata.subject && (
                            <p>
                              <span className="text-slate-500">Subject:</span>{" "}
                              <span className="text-slate-200">{act.metadata.subject}</span>
                            </p>
                          )}
                          {act.metadata.intent && (
                            <p>
                              <span className="text-slate-500">Intent:</span>{" "}
                              <span className="text-amber-400 font-semibold">{act.metadata.intent}</span>
                            </p>
                          )}
                          {act.metadata.salary && (
                            <p>
                              <span className="text-slate-500">Salary:</span>{" "}
                              <span className="text-emerald-400 font-semibold">{act.metadata.salary}</span>
                            </p>
                          )}
                          {act.metadata.deadline && (
                            <p>
                              <span className="text-slate-500">Deadline:</span>{" "}
                              <span className="text-rose-400 font-semibold">{act.metadata.deadline}</span>
                            </p>
                          )}
                          {act.metadata.messageId && (
                            <p className="text-[10px] text-slate-500 truncate">ID: {act.metadata.messageId}</p>
                          )}
                        </div>
                      )}

                      {/* Action & Status Tags */}
                      <div className="flex flex-wrap gap-1 pt-2 border-t border-white/[0.04]">
                        {getActivityTags(act).map((t, tidx) => (
                          <span
                            key={tidx}
                            className={`px-1.5 py-0.5 rounded text-[9px] font-mono font-medium border inline-flex items-center gap-1 ${t.colorClass}`}
                          >
                            <Tag size={9} />
                            {t.label}
                          </span>
                        ))}
                      </div>
                    </div>
                  ))
                ) : (
                  <div className="text-center py-16 text-slate-400 text-xs space-y-2">
                    <div className="w-8 h-8 rounded-lg bg-white/[0.04] text-slate-500 flex items-center justify-center mx-auto border border-white/[0.06]">
                      <Info size={16} />
                    </div>
                    <p className="font-medium text-slate-300">No activity recorded for this date.</p>
                  </div>
                )}
              </div>
            </div>

            {/* Sheet Footer */}
            <div className="border-t border-white/[0.06] pt-3 mt-3 bg-[#141720] sticky bottom-0">
              <button
                type="button"
                onClick={() => setSelectedDateStr(null)}
                className="w-full bg-white/[0.05] hover:bg-white/[0.08] border border-white/[0.08] text-slate-200 py-2 rounded-lg text-xs font-medium transition-colors cursor-pointer"
              >
                Close Drawer
              </button>
            </div>
          </div>
        </div>
      )}

      <EmailThreadActionModal
        isOpen={Boolean(modalThread)}
        onClose={() => setModalThread(null)}
        thread={modalThread?.thread || null}
        initialMode={modalThread?.mode || "reply"}
        onSent={() => refetch()}
      />
    </div>
  );
}
