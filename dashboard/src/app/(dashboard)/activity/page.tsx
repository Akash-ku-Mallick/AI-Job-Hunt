"use client";

import { useState, useEffect } from "react";
import {
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  Mail,
  UserCheck,
  Briefcase,
  Clock,
  X,
  Sparkles,
  Info,
  Building2,
  ExternalLink,
  CheckCircle2,
  Layers,
  Activity,
  Filter,
  Tag,
  Search
} from "lucide-react";
import {
  useGetActivitiesQuery,
  useLazyGetActivitySuggestionsQuery,
  useLazySearchActivitiesQuery,
} from "@/lib/store/api/activitiesApi";

function getActivityTags(act: any): { label: string; colorClass: string }[] {
  const tags: { label: string; colorClass: string }[] = [];
  const type = act.type || "";
  const meta = act.metadata || {};

  if (type === "EMAIL_SENT") {
    tags.push({ label: "OUTREACH_SENT", colorClass: "bg-emerald-950/90 text-emerald-300 border-emerald-800/90" });
    tags.push({ label: "SMTP_VERIFIED", colorClass: "bg-indigo-950/90 text-indigo-300 border-indigo-800/90" });
    if (meta.company) {
      tags.push({ label: meta.company.toUpperCase(), colorClass: "bg-purple-950/90 text-purple-300 border-purple-800/90" });
    }
  } else if (type === "EMAIL_RECEIVED") {
    tags.push({ label: "REPLY_RECEIVED", colorClass: "bg-blue-950/90 text-blue-300 border-blue-800/90" });
    if (meta.intent) {
      const intentColors: Record<string, string> = {
        "OFFER": "bg-emerald-950/90 text-emerald-300 border-emerald-800/90",
        "INTERVIEW_INVITE": "bg-amber-950/90 text-amber-300 border-amber-800/90",
        "REJECTION": "bg-rose-950/90 text-rose-300 border-rose-800/90",
        "AUTO_REPLY": "bg-slate-800 text-slate-300 border-slate-700"
      };
      tags.push({ 
        label: meta.intent.replace("_", " "), 
        colorClass: intentColors[meta.intent] || "bg-indigo-950/90 text-indigo-300 border-indigo-800/90" 
      });
    }
    if (meta.company) {
      tags.push({ label: meta.company.toUpperCase(), colorClass: "bg-purple-950/90 text-purple-300 border-purple-800/90" });
    }
  } else if (type === "HR_ENRICHED") {
    tags.push({ label: "HR_SCANNED", colorClass: "bg-indigo-950/90 text-indigo-300 border-indigo-800/90" });
    tags.push({ label: "CANARY_CHECKED", colorClass: "bg-blue-950/90 text-blue-300 border-blue-800/90" });
    tags.push({ label: "CATCH_ALL_TESTED", colorClass: "bg-amber-950/90 text-amber-300 border-amber-800/90" });
    if (meta.recordsCount) {
      tags.push({ label: `${meta.recordsCount} RECORDS`, colorClass: "bg-emerald-950/90 text-emerald-300 border-emerald-800/90" });
    }
  } else if (type === "JOB_SCRAPED") {
    tags.push({ label: "JOB_SCRAPED", colorClass: "bg-blue-950/90 text-blue-300 border-blue-800/90" });
    tags.push({ label: "INDEED_ACTIVE", colorClass: "bg-indigo-950/90 text-indigo-300 border-indigo-800/90" });
    tags.push({ label: "RELATIONS_SYNCD", colorClass: "bg-purple-950/90 text-purple-300 border-purple-800/90" });
  } else {
    tags.push({ label: type, colorClass: "bg-slate-800 text-slate-300 border-slate-700" });
  }

  if (Array.isArray(meta.tags)) {
    meta.tags.forEach((t: string) => {
      tags.push({ label: t.toUpperCase(), colorClass: "bg-slate-800 text-slate-200 border-slate-700" });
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

  const year = currentDate.getFullYear();
  const month = currentDate.getMonth(); // 0-indexed
  const monthStr = `${year}-${String(month + 1).padStart(2, '0')}`;

  const { data: activitiesData, isFetching: loading } = useGetActivitiesQuery({ month: monthStr });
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

  // Calculate Monthly Totals for Material Metric Cards
  let totalEmailsMonth = 0;
  let totalEnrichedMonth = 0;
  let totalJobsMonth = 0;
  let totalRepliesMonth = 0;
  let activeDaysCount = 0;

  Object.entries(activitiesByDate).forEach(([dStr, list]) => {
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

  // Scraper runs don't always emit a JOB_SCRAPED activity log entry; fall
  // back to a count derived server-side from the jobs collection.
  if (totalJobsMonth === 0 && activitiesData?.jobsScrapedFallbackCount) {
    totalJobsMonth = activitiesData.jobsScrapedFallbackCount;
  }


  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 p-4 sm:p-6 lg:p-8 font-sans antialiased selection:bg-indigo-500 selection:text-white">
      <div className="max-w-7xl mx-auto space-y-6">

        {/* Material 3 App Bar & Header */}
        <div className="bg-slate-900/80 border border-slate-800/80 rounded-3xl p-6 shadow-xl backdrop-blur-md flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="space-y-1">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-2xl bg-indigo-500/10 border border-indigo-500/20 text-indigo-400 flex items-center justify-center shadow-inner">
                <CalendarIcon className="w-6 h-6" />
              </div>
              <div>
                <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-white flex items-center gap-2">
                  Activity & Outreach Calendar
                  {loading && (
                    <span className="inline-block w-2.5 h-2.5 rounded-full bg-indigo-500 animate-ping" />
                  )}
                </h1>
                <p className="text-slate-400 text-xs sm:text-sm">
                  Track email outreach, job scraping runs, and HR enrichment activities by date.
                </p>
              </div>
            </div>
          </div>

          {/* Month & Navigation Control Bar */}
          <div className="flex items-center gap-3 self-end md:self-center">
            <button
              onClick={todayMonth}
              className="px-4 py-2 rounded-full bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold tracking-wider uppercase shadow-lg shadow-indigo-600/30 active:scale-95 transition-all"
            >
              Today
            </button>
            <div className="flex items-center bg-slate-800/90 rounded-full border border-slate-700/80 p-1 shadow-inner">
              <button
                onClick={prevMonth}
                title="Previous Month"
                className="p-2 rounded-full hover:bg-slate-700 text-slate-300 active:scale-90 transition-all"
              >
                <ChevronLeft size={18} />
              </button>
              <span className="px-4 font-bold text-white text-sm tracking-wide select-none min-w-[140px] text-center">
                {monthNames[month]} {year}
              </span>
              <button
                onClick={nextMonth}
                title="Next Month"
                className="p-2 rounded-full hover:bg-slate-700 text-slate-300 active:scale-90 transition-all"
              >
                <ChevronRight size={18} />
              </button>
            </div>
          </div>
        </div>

        {/* Search Bar Row */}
        <div className="relative max-w-2xl mx-auto w-full z-20">
          <div className="relative flex items-center bg-slate-900/80 border border-slate-800/80 rounded-2xl shadow-xl backdrop-blur-md px-4 py-2 hover:border-slate-700/80 transition-all focus-within:border-indigo-500/80 focus-within:ring-2 focus-within:ring-indigo-500/20">
            <Search className="w-5 h-5 text-slate-400 mr-3" />
            <input
              type="text"
              placeholder="Search activity by company name, HR email, job title or activity details..."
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
              className="w-full bg-transparent text-slate-100 placeholder-slate-500 text-sm focus:outline-none py-1.5"
            />
            {searchQuery && (
              <button
                onClick={handleClearSearch}
                className="p-1 rounded-full hover:bg-slate-800 text-slate-400 hover:text-white transition-colors mr-2"
                title="Clear search"
              >
                <X className="w-4 h-4" />
              </button>
            )}
            <button
              onClick={() => handleSearch(searchQuery)}
              className="px-4 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold tracking-wide shadow-md active:scale-95 transition-all shrink-0"
            >
              Search
            </button>
          </div>

          {/* Suggestions Dropdown */}
          {showSuggestions && suggestions.length > 0 && (
            <div className="absolute top-full left-0 right-0 mt-2 bg-slate-900 border border-slate-800 rounded-2xl shadow-2xl overflow-hidden z-50 divide-y divide-slate-800/60">
              {suggestions.map((suggestion, idx) => (
                <div
                  key={idx}
                  onClick={() => {
                    setSearchQuery(suggestion.text);
                    handleSearch(suggestion.text);
                  }}
                  className="px-4 py-3 hover:bg-slate-800/60 text-slate-200 cursor-pointer flex items-center justify-between text-xs transition-colors"
                >
                  <div className="flex items-center gap-3">
                    <span className={`px-2 py-0.5 rounded font-mono font-bold text-[9px] uppercase tracking-wider ${
                      suggestion.type === 'company'
                        ? 'bg-purple-950/80 text-purple-400 border border-purple-800/50'
                        : suggestion.type === 'jobTitle'
                        ? 'bg-blue-950/80 text-blue-400 border border-blue-800/50'
                        : suggestion.type === 'recipientEmail'
                        ? 'bg-emerald-950/80 text-emerald-400 border border-emerald-800/50'
                        : suggestion.type === 'tag'
                        ? 'bg-slate-800 text-slate-300 border border-slate-700'
                        : 'bg-indigo-950/80 text-indigo-400 border border-indigo-800/50'
                    }`}>
                      {suggestion.type === 'recipientEmail' ? 'Email' : suggestion.type === 'jobTitle' ? 'Job' : suggestion.type}
                    </span>
                    <span className="font-medium text-white truncate max-w-[320px] sm:max-w-[450px]">
                      {suggestion.text}
                    </span>
                  </div>
                  <ChevronRight size={14} className="text-slate-500" />
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Material 3 Summary Stat Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
          <div className="bg-slate-900/60 border border-slate-800/80 rounded-2xl p-4 flex items-center justify-between shadow-lg hover:border-emerald-500/40 transition-all group">
            <div>
              <p className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">Emails Sent</p>
              <h3 className="text-2xl font-black text-emerald-400 mt-0.5">{totalEmailsMonth}</h3>
              <p className="text-[10px] text-slate-500 mt-0.5">This month</p>
            </div>
            <div className="w-10 h-10 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 flex items-center justify-center group-hover:scale-110 transition-transform">
              <Mail size={20} />
            </div>
          </div>

          <div className="bg-slate-900/60 border border-slate-800/80 rounded-2xl p-4 flex items-center justify-between shadow-lg hover:border-blue-500/40 transition-all group">
            <div>
              <p className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">Replies Received</p>
              <h3 className="text-2xl font-black text-blue-400 mt-0.5">{totalRepliesMonth}</h3>
              <p className="text-[10px] text-slate-500 mt-0.5">This month</p>
            </div>
            <div className="w-10 h-10 rounded-2xl bg-blue-500/10 border border-blue-500/20 text-blue-400 flex items-center justify-center group-hover:scale-110 transition-transform">
              <Mail size={20} />
            </div>
          </div>

          <div className="bg-slate-900/60 border border-slate-800/80 rounded-2xl p-4 flex items-center justify-between shadow-lg hover:border-indigo-500/40 transition-all group">
            <div>
              <p className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">HR Enriched</p>
              <h3 className="text-2xl font-black text-indigo-400 mt-0.5">{totalEnrichedMonth}</h3>
              <p className="text-[10px] text-slate-500 mt-0.5">This month</p>
            </div>
            <div className="w-10 h-10 rounded-2xl bg-indigo-500/10 border border-indigo-500/20 text-indigo-400 flex items-center justify-center group-hover:scale-110 transition-transform">
              <UserCheck size={20} />
            </div>
          </div>

          <div className="bg-slate-900/60 border border-slate-800/80 rounded-2xl p-4 flex items-center justify-between shadow-lg hover:border-blue-500/40 transition-all group">
            <div>
              <p className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">Jobs Scraped</p>
              <h3 className="text-2xl font-black text-blue-400 mt-0.5">{totalJobsMonth}</h3>
              <p className="text-[10px] text-slate-500 mt-0.5">This month</p>
            </div>
            <div className="w-10 h-10 rounded-2xl bg-blue-500/10 border border-blue-500/20 text-blue-400 flex items-center justify-center group-hover:scale-110 transition-transform">
              <Briefcase size={20} />
            </div>
          </div>

          <div className="bg-slate-900/60 border border-slate-800/80 rounded-2xl p-4 flex items-center justify-between shadow-lg hover:border-purple-500/40 transition-all group">
            <div>
              <p className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">Active Days</p>
              <h3 className="text-2xl font-black text-purple-400 mt-0.5">{activeDaysCount}</h3>
              <p className="text-[10px] text-slate-500 mt-0.5">With recorded activity</p>
            </div>
            <div className="w-10 h-10 rounded-2xl bg-purple-500/10 border border-purple-500/20 text-purple-400 flex items-center justify-center group-hover:scale-110 transition-transform">
              <Activity size={20} />
            </div>
          </div>
        </div>


        {hasSearched ? (
          <div className="bg-slate-900/80 border border-slate-800/80 rounded-3xl p-6 backdrop-blur-md shadow-2xl space-y-6">
            <div className="flex items-center justify-between border-b border-slate-800/80 pb-4">
              <div className="space-y-1">
                <h2 className="text-lg font-bold text-white flex items-center gap-2">
                  Search Results
                  <span className="text-xs font-mono px-2 py-0.5 rounded-full bg-slate-800 border border-slate-700 text-slate-400 font-normal">
                    {searchResults.length} {searchResults.length === 1 ? 'match' : 'matches'} for "{activeSearchTerm}"
                  </span>
                </h2>
                <p className="text-xs text-slate-400">
                  Showing matches found in activities, outreach emails, jobs and HR enrichments.
                </p>
              </div>
              <button
                onClick={handleClearSearch}
                className="px-4 py-2 rounded-full border border-slate-700 hover:border-slate-600 bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold tracking-wide transition-all active:scale-95 flex items-center gap-2"
              >
                <ChevronLeft size={14} />
                Back to Calendar
              </button>
            </div>

            {searchLoading ? (
              <div className="text-center py-20 space-y-4">
                <span className="inline-block w-8 h-8 rounded-full border-4 border-indigo-500/20 border-t-indigo-500 animate-spin" />
                <p className="text-sm text-slate-400">Searching activity records...</p>
              </div>
            ) : searchResults.length > 0 ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 max-h-[600px] overflow-y-auto pr-2">
                {searchResults.map((act, i) => (
                  <div
                    key={i}
                    onClick={() => {
                      setSelectedDateStr(act.date_str || new Date(act.timestamp).toISOString().split('T')[0]);
                      setSelectedDayActivities([act]);
                    }}
                    className="bg-slate-900/50 hover:bg-slate-800/50 border border-slate-800/80 hover:border-indigo-500/40 rounded-2xl p-5 space-y-3 cursor-pointer shadow-md hover:shadow-xl hover:scale-[1.01] transition-all duration-200"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[10px] font-bold border ${
                        act.type === "EMAIL_SENT"
                          ? "bg-emerald-950 text-emerald-400 border border-emerald-800"
                          : act.type === "EMAIL_RECEIVED"
                          ? "bg-blue-950 text-blue-400 border border-blue-800"
                          : act.type === "HR_ENRICHED"
                          ? "bg-indigo-950 text-indigo-400 border border-indigo-800"
                          : "bg-slate-900 text-slate-400 border border-slate-700"
                      }`}>
                        {(act.type === "EMAIL_SENT" || act.type === "EMAIL_RECEIVED") && <Mail size={10} />}
                        {act.type === "HR_ENRICHED" && <UserCheck size={10} />}
                        {act.type === "JOB_SCRAPED" && <Briefcase size={10} />}
                        {act.type}
                      </span>
                      
                      <span className="text-[10px] font-mono text-slate-400 flex items-center gap-1">
                        <CalendarIcon size={10} />
                        {act.date_str || new Date(act.timestamp).toISOString().split('T')[0]} @ {formatTime(act.timestamp)}
                      </span>
                    </div>

                    <h3 className="font-bold text-white text-sm tracking-wide line-clamp-1">{act.title}</h3>
                    <p className="text-xs text-slate-300 leading-relaxed line-clamp-2">{act.description}</p>
                    
                    {/* Tags */}
                    <div className="flex flex-wrap gap-1 pt-2 border-t border-slate-800/50">
                      {getActivityTags(act).slice(0, 3).map((t, tidx) => (
                        <span
                          key={tidx}
                          className={`px-2 py-0.5 rounded-full text-[9px] font-mono font-semibold border inline-flex items-center gap-1 shadow-sm ${t.colorClass}`}
                        >
                          {t.label}
                        </span>
                      ))}
                      {getActivityTags(act).length > 3 && (
                        <span className="px-2 py-0.5 rounded-full text-[9px] font-mono bg-slate-800 border border-slate-700 text-slate-400">
                          +{getActivityTags(act).length - 3} more
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="text-center py-20 text-slate-400 text-sm space-y-3">
                <div className="w-12 h-12 rounded-2xl bg-slate-800/60 text-slate-500 flex items-center justify-center mx-auto border border-slate-700/60">
                  <Info size={24} />
                </div>
                <p className="font-medium text-slate-300">No matching activities found.</p>
                <p className="text-xs text-slate-500">Try checking spelling or searching for another keyword.</p>
              </div>
            )}
          </div>
        ) : (
          <>
            {/* Legend & Filter Bar */}
            <div className="bg-slate-900/60 border border-slate-800/80 p-4 rounded-2xl flex flex-wrap items-center justify-between gap-4 text-xs text-slate-300 shadow-md">
              <div className="flex flex-wrap items-center gap-5">
                <span className="font-semibold text-white tracking-wide uppercase text-[11px]">Legend:</span>
                <span className="inline-flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 shadow-sm shadow-emerald-500/50" />
                  Email Sent to HR
                </span>
                <span className="inline-flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full bg-blue-400 shadow-sm shadow-blue-500/50" />
                  Reply Received
                </span>
                <span className="inline-flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full bg-indigo-400 shadow-sm shadow-indigo-500/50" />
                  HR CSV Enriched
                </span>
                <span className="inline-flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full bg-slate-500 shadow-sm shadow-slate-500/50" />
                  Job Scraped
                </span>
              </div>

              {/* Filter Pills */}
              <div className="flex items-center gap-1.5 bg-slate-800/80 p-1 rounded-full border border-slate-700/60">
                <Filter size={12} className="text-slate-400 ml-2" />
                {["ALL", "EMAIL_SENT", "EMAIL_RECEIVED", "HR_ENRICHED", "JOB_SCRAPED"].map((type) => (
                  <button
                    key={type}
                    onClick={() => setFilterType(type)}
                    className={`px-3 py-1 rounded-full text-[11px] font-semibold transition-all ${
                      filterType === type
                        ? "bg-indigo-600 text-white shadow-md shadow-indigo-600/30"
                        : "text-slate-400 hover:text-white hover:bg-slate-700/60"
                    }`}
                  >
                    {type === "ALL" ? "All Types" : type.replace("_", " ")}
                  </button>
                ))}
              </div>
            </div>

            {/* Material 3 Calendar Grid Container */}
            <div className="bg-slate-900/80 border border-slate-800/80 rounded-3xl p-6 backdrop-blur-md shadow-2xl space-y-4">
              
              {/* Day Headers */}
              <div className="grid grid-cols-7 gap-3 text-center text-xs font-bold uppercase tracking-wider text-slate-400 pb-2 border-b border-slate-800/80">
                <div>Sun</div>
                <div>Mon</div>
                <div>Tue</div>
                <div>Wed</div>
                <div>Thu</div>
                <div>Fri</div>
                <div>Sat</div>
              </div>

              {/* Day Grid Cells */}
              <div className="grid grid-cols-7 gap-3">
                {/* Empty slots for month offset */}
                {Array.from({ length: firstDayIndex }).map((_, i) => (
                  <div 
                    key={`empty-${i}`} 
                    className="min-h-[120px] rounded-2xl bg-slate-950/20 border border-slate-900/50 opacity-20 select-none" 
                  />
                ))}

                {/* Month Days */}
                {Array.from({ length: daysInMonth }).map((_, i) => {
                  const dayNum = i + 1;
                  const dateStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(dayNum).padStart(2, '0')}`;
                  const rawActivities = activitiesByDate[dateStr] || [];
                  const dayActivities = filterType === "ALL" 
                    ? rawActivities 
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
                      className={`min-h-[120px] p-3 rounded-2xl border transition-all duration-200 cursor-pointer flex flex-col justify-between relative overflow-hidden group ${
                        isSelected
                          ? "bg-indigo-950/90 border-indigo-500 ring-2 ring-indigo-500/40 shadow-2xl scale-[1.02]"
                          : isToday
                          ? "bg-slate-800/90 border-indigo-500/80 shadow-md shadow-indigo-500/10"
                          : "bg-slate-900/60 hover:bg-slate-800/80 border-slate-800/80 hover:border-slate-700 hover:shadow-xl hover:scale-[1.01]"
                      }`}
                    >
                      {/* Top Bar inside day card */}
                      <div className="flex items-center justify-between">
                        <span className={`text-xs font-bold font-mono ${
                          isToday
                            ? "w-7 h-7 rounded-full bg-indigo-600 text-white flex items-center justify-center shadow-lg shadow-indigo-600/40 ring-4 ring-indigo-500/20"
                            : "text-slate-300 group-hover:text-white"
                        }`}>
                          {dayNum}
                        </span>
                        
                        {dayActivities.length > 0 && (
                          <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-slate-800 text-slate-300 border border-slate-700 font-semibold shadow-sm">
                            {dayActivities.length} act
                          </span>
                        )}
                      </div>

                      {/* Activity Chip Pills */}
                      <div className="space-y-1.5 my-2">
                        {emailsCount > 0 && (
                          <div className="flex items-center gap-1.5 bg-emerald-950/80 border border-emerald-800/80 text-emerald-300 px-2 py-0.5 rounded-lg text-[10px] font-medium truncate group-hover:border-emerald-600 transition-colors">
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0" />
                            <span className="truncate">{emailsCount} Sent</span>
                          </div>
                        )}
                        {repliesCount > 0 && (
                          <div className="flex items-center gap-1.5 bg-blue-950/80 border border-blue-800/80 text-blue-300 px-2 py-0.5 rounded-lg text-[10px] font-medium truncate group-hover:border-blue-600 transition-colors">
                            <span className="w-1.5 h-1.5 rounded-full bg-blue-400 shrink-0" />
                            <span className="truncate">{repliesCount} Reply{repliesCount > 1 ? 'ies' : ''}</span>
                          </div>
                        )}
                        {enrichedCount > 0 && (
                          <div className="flex items-center gap-1.5 bg-indigo-950/80 border border-indigo-800/80 text-indigo-300 px-2 py-0.5 rounded-lg text-[10px] font-medium truncate group-hover:border-indigo-600 transition-colors">
                            <span className="w-1.5 h-1.5 rounded-full bg-indigo-400 shrink-0" />
                            <span className="truncate">{enrichedCount} Enriched</span>
                          </div>
                        )}
                        {jobsCount > 0 && (
                          <div className="flex items-center gap-1.5 bg-slate-900 border border-slate-800 text-slate-300 px-2 py-0.5 rounded-lg text-[10px] font-medium truncate group-hover:border-slate-700 transition-colors">
                            <span className="w-1.5 h-1.5 rounded-full bg-slate-500 shrink-0" />
                            <span className="truncate">{jobsCount} Scraped</span>
                          </div>
                        )}
                      </div>

                      {/* Bottom date string hint */}
                      <div className="text-[9px] text-slate-500 font-mono tracking-tighter">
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

      {/* Material 3 Side Sheet / Activity Details Modal */}
      {selectedDateStr && (
        <div className="fixed inset-0 z-50 flex items-center justify-end bg-slate-950/80 backdrop-blur-md animate-fadeIn">
          <div className="bg-slate-900 border-l border-slate-800 w-full max-w-md sm:max-w-lg h-full p-6 shadow-2xl flex flex-col justify-between text-slate-100 overflow-hidden">

            <div className="space-y-6 flex-1 overflow-y-auto pr-1">
              
              {/* Sheet Header */}
              <div className="flex items-center justify-between border-b border-slate-800 pb-4 sticky top-0 bg-slate-900 z-10">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-2xl bg-indigo-500/10 border border-indigo-500/20 text-indigo-400 flex items-center justify-center">
                    <CalendarIcon size={20} />
                  </div>
                  <div>
                    <h3 className="text-lg font-bold text-white tracking-tight">Activity Breakdown</h3>
                    <p className="text-xs text-slate-400 font-mono">
                      Date: <span className="text-indigo-300 font-semibold">{selectedDateStr}</span>
                    </p>
                  </div>
                </div>

                <button
                  onClick={() => setSelectedDateStr(null)}
                  title="Close Side Sheet"
                  className="p-2 rounded-full hover:bg-slate-800 text-slate-400 hover:text-white transition-all active:scale-90"
                >
                  <X size={20} />
                </button>
              </div>

              {/* Activity Timeline List */}
              <div className="space-y-4">
                {selectedDayActivities.length > 0 ? (
                  selectedDayActivities.map((act, i) => (
                    <div 
                      key={i} 
                      className="bg-slate-800/60 border border-slate-700/60 rounded-2xl p-4 space-y-3 shadow-md hover:border-slate-600 transition-all"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold ${
                          act.type === "EMAIL_SENT"
                            ? "bg-emerald-950 text-emerald-400 border border-emerald-800"
                            : act.type === "EMAIL_RECEIVED"
                            ? "bg-blue-950 text-blue-400 border border-blue-800"
                            : act.type === "HR_ENRICHED"
                            ? "bg-indigo-950 text-indigo-400 border border-indigo-800"
                            : "bg-slate-900 text-slate-400 border border-slate-700"
                        }`}>
                          {(act.type === "EMAIL_SENT" || act.type === "EMAIL_RECEIVED") && <Mail size={12} />}
                          {act.type === "HR_ENRICHED" && <UserCheck size={12} />}
                          {act.type === "JOB_SCRAPED" && <Briefcase size={12} />}
                          {act.type}
                        </span>

                        <span className="text-xs font-mono text-slate-400 flex items-center gap-1">
                          <Clock size={12} />
                          {formatTime(act.timestamp)}
                        </span>
                      </div>

                      <h4 className="font-bold text-white text-sm tracking-wide">{act.title}</h4>
                      <p className="text-xs text-slate-300 leading-relaxed">{act.description}</p>

                      {/* Metadata Property Box */}
                      {act.metadata && Object.keys(act.metadata).length > 0 && (
                        <div className="mt-3 bg-slate-950/60 p-3.5 rounded-xl border border-slate-800/80 text-xs space-y-1.5 font-mono text-slate-300">
                          {act.metadata.senderEmail && (
                            <p><span className="text-slate-500">Sender Email:</span> <span className="text-indigo-300">{act.metadata.senderEmail}</span></p>
                          )}
                          {act.metadata.recipientEmail && (
                            <p><span className="text-slate-500">Recipient:</span> <span className="text-emerald-400">{act.metadata.recipientEmail}</span></p>
                          )}
                          {act.metadata.company && (
                            <p><span className="text-slate-500">Company:</span> <span className="text-indigo-300">{act.metadata.company}</span></p>
                          )}
                          {act.metadata.jobTitle && (
                            <p><span className="text-slate-500">Job Role:</span> <span className="text-white">{act.metadata.jobTitle}</span></p>
                          )}
                          {act.metadata.subject && (
                            <p><span className="text-slate-500">Subject:</span> <span className="text-slate-200">{act.metadata.subject}</span></p>
                          )}
                          {act.metadata.intent && (
                            <p><span className="text-slate-500">Intent:</span> <span className="text-amber-400 font-semibold">{act.metadata.intent}</span></p>
                          )}
                          {act.metadata.salary && (
                            <p><span className="text-slate-500">Salary Offered:</span> <span className="text-emerald-400 font-bold">{act.metadata.salary}</span></p>
                          )}
                          {act.metadata.deadline && (
                            <p><span className="text-slate-500">Deadline:</span> <span className="text-rose-400 font-semibold">{act.metadata.deadline}</span></p>
                          )}
                          {act.metadata.messageId && (
                            <p className="text-[10px] text-slate-500 truncate">ID: {act.metadata.messageId}</p>
                          )}
                        </div>
                      )}

                      {/* Action & Status Tags */}
                      <div className="flex flex-wrap gap-1.5 pt-2 border-t border-slate-700/50">
                        {getActivityTags(act).map((t, tidx) => (
                          <span
                            key={tidx}
                            className={`px-2.5 py-0.5 rounded-full text-[10px] font-mono font-bold border inline-flex items-center gap-1 shadow-sm ${t.colorClass}`}
                          >
                            <Tag size={9} />
                            {t.label}
                          </span>
                        ))}
                      </div>
                    </div>
                  ))
                ) : (
                  <div className="text-center py-16 text-slate-400 text-sm space-y-3">
                    <div className="w-12 h-12 rounded-2xl bg-slate-800/60 text-slate-500 flex items-center justify-center mx-auto border border-slate-700/60">
                      <Info size={24} />
                    </div>
                    <p className="font-medium text-slate-300">No activity recorded for this date.</p>
                  </div>
                )}
              </div>
            </div>

            {/* Material Sheet Footer */}
            <div className="border-t border-slate-800 pt-4 mt-4 bg-slate-900 sticky bottom-0">
              <button
                onClick={() => setSelectedDateStr(null)}
                className="w-full bg-indigo-600 hover:bg-indigo-500 text-white py-3 rounded-full text-xs font-semibold uppercase tracking-wider shadow-lg shadow-indigo-600/30 active:scale-95 transition-all"
              >
                Close Side Sheet
              </button>
            </div>

          </div>
        </div>
      )}

    </div>
  );
}
