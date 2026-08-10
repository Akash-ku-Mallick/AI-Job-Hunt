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
  CheckCircle2
} from "lucide-react";

export default function ActivityCalendarPage() {
  const [currentDate, setCurrentDate] = useState(new Date());
  const [activitiesByDate, setActivitiesByDate] = useState<Record<string, any[]>>({});
  const [selectedDateStr, setSelectedDateStr] = useState<string | null>(null);
  const [selectedDayActivities, setSelectedDayActivities] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);

  const year = currentDate.getFullYear();
  const month = currentDate.getMonth(); // 0-indexed

  useEffect(() => {
    fetchMonthActivities();
  }, [currentDate]);

  const fetchMonthActivities = async () => {
    setLoading(true);
    const monthStr = `${year}-${String(month + 1).padStart(2, '0')}`;
    try {
      const res = await fetch(`/api/activities?month=${monthStr}`);
      const data = await res.json();
      if (data.activitiesByDate) {
        setActivitiesByDate(data.activitiesByDate);
      }
    } catch (err) {
      console.error("Error fetching activities:", err);
    } finally {
      setLoading(false);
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

  return (
    <div className="min-h-screen bg-slate-900 text-slate-100 p-6">
      <div className="max-w-7xl mx-auto space-y-6">
        
        {/* Header */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-800 pb-6">
          <div>
            <h1 className="text-3xl font-bold tracking-tight text-white flex items-center gap-3">
              <CalendarIcon className="text-indigo-400 w-8 h-8" />
              Activity & Outreach Calendar
            </h1>
            <p className="text-slate-400 mt-1 text-sm">
              Track email outreach, job scraping runs, and HR enrichment activities by date. Click any date to expand full details.
            </p>
          </div>

          {/* Month Controls */}
          <div className="flex items-center gap-3">
            <button
              onClick={todayMonth}
              className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-semibold transition-colors"
            >
              Today
            </button>
            <div className="flex items-center bg-slate-800/80 rounded-xl border border-slate-700/80 p-1">
              <button
                onClick={prevMonth}
                className="p-1.5 hover:bg-slate-700 rounded-lg text-slate-300 transition-colors"
              >
                <ChevronLeft size={18} />
              </button>
              <span className="px-4 font-bold text-white text-sm">
                {monthNames[month]} {year}
              </span>
              <button
                onClick={nextMonth}
                className="p-1.5 hover:bg-slate-700 rounded-lg text-slate-300 transition-colors"
              >
                <ChevronRight size={18} />
              </button>
            </div>
          </div>
        </div>

        {/* Activity Color Legend */}
        <div className="flex flex-wrap items-center gap-4 bg-slate-800/40 p-4 rounded-xl border border-slate-700/60 text-xs text-slate-300">
          <span className="font-semibold text-white">Legend:</span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 inline-block shadow-sm shadow-emerald-500/50" />
            Email Sent to HR
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-indigo-500 inline-block shadow-sm shadow-indigo-500/50" />
            HR CSV Enriched
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-blue-500 inline-block shadow-sm shadow-blue-500/50" />
            Job Scraped
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-amber-500 inline-block shadow-sm shadow-amber-500/50" />
            Pending / Follow-up
          </span>
        </div>

        {/* Calendar Grid */}
        <div className="bg-slate-800/40 border border-slate-700/70 rounded-2xl p-6 backdrop-blur-sm shadow-xl">
          {/* Day Headers */}
          <div className="grid grid-cols-7 gap-2 mb-3 text-center text-xs font-bold uppercase tracking-wider text-slate-400">
            <div>Sun</div>
            <div>Mon</div>
            <div>Tue</div>
            <div>Wed</div>
            <div>Thu</div>
            <div>Fri</div>
            <div>Sat</div>
          </div>

          {/* Day Cells */}
          <div className="grid grid-cols-7 gap-2">
            {/* Empty slots for month start */}
            {Array.from({ length: firstDayIndex }).map((_, i) => (
              <div key={`empty-${i}`} className="h-28 rounded-xl bg-slate-900/20 border border-slate-800/40 opacity-30" />
            ))}

            {/* Month days */}
            {Array.from({ length: daysInMonth }).map((_, i) => {
              const dayNum = i + 1;
              const dateStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(dayNum).padStart(2, '0')}`;
              const dayActivities = activitiesByDate[dateStr] || [];
              const isToday = dateStr === todayStr;
              const isSelected = dateStr === selectedDateStr;

              const emailsCount = dayActivities.filter(a => a.type === "EMAIL_SENT").length;
              const enrichedCount = dayActivities.filter(a => a.type === "HR_ENRICHED").length;
              const jobsCount = dayActivities.filter(a => a.type === "JOB_SCRAPED").length;

              return (
                <div
                  key={dayNum}
                  onClick={() => handleDateClick(dateStr)}
                  className={`h-28 p-2.5 rounded-xl border transition-all cursor-pointer flex flex-col justify-between relative overflow-hidden ${
                    isSelected 
                      ? "bg-indigo-950/90 border-indigo-500 ring-2 ring-indigo-500/30" 
                      : isToday
                      ? "bg-slate-800/90 border-indigo-500/60"
                      : "bg-slate-800/40 hover:bg-slate-800/80 border-slate-700/60"
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className={`text-xs font-bold ${
                      isToday 
                        ? "bg-indigo-600 text-white w-6 h-6 rounded-full flex items-center justify-center shadow" 
                        : "text-slate-300"
                    }`}>
                      {dayNum}
                    </span>
                    {dayActivities.length > 0 && (
                      <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-700/80 text-slate-300 font-semibold">
                        {dayActivities.length} act
                      </span>
                    )}
                  </div>

                  {/* Activity Indicators */}
                  <div className="space-y-1 my-1">
                    {emailsCount > 0 && (
                      <div className="flex items-center gap-1.5 bg-emerald-950/80 border border-emerald-800/80 text-emerald-300 px-2 py-0.5 rounded text-[10px] font-medium truncate">
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0" />
                        <span className="truncate">{emailsCount} Email{emailsCount > 1 ? 's' : ''} Sent</span>
                      </div>
                    )}
                    {enrichedCount > 0 && (
                      <div className="flex items-center gap-1.5 bg-indigo-950/80 border border-indigo-800/80 text-indigo-300 px-2 py-0.5 rounded text-[10px] font-medium truncate">
                        <span className="w-1.5 h-1.5 rounded-full bg-indigo-400 shrink-0" />
                        <span className="truncate">{enrichedCount} Enriched</span>
                      </div>
                    )}
                    {jobsCount > 0 && (
                      <div className="flex items-center gap-1.5 bg-blue-950/80 border border-blue-800/80 text-blue-300 px-2 py-0.5 rounded text-[10px] font-medium truncate">
                        <span className="w-1.5 h-1.5 rounded-full bg-blue-400 shrink-0" />
                        <span className="truncate">{jobsCount} Jobs</span>
                      </div>
                    )}
                  </div>

                  <div className="text-[10px] text-slate-500 font-mono">
                    {dateStr}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

      </div>

      {/* Expanded Date Activity Drawer / Modal */}
      {selectedDateStr && (
        <div className="fixed inset-0 z-50 flex items-center justify-end bg-slate-950/80 backdrop-blur-sm animate-fadeIn">
          <div className="bg-slate-900 border-l border-slate-700/80 w-full max-w-lg h-full p-6 shadow-2xl flex flex-col justify-between text-slate-100 overflow-y-auto">
            
            <div className="space-y-6">
              {/* Drawer Header */}
              <div className="flex items-center justify-between border-b border-slate-800 pb-4">
                <div>
                  <h3 className="text-xl font-bold text-white flex items-center gap-2">
                    <CalendarIcon className="text-indigo-400 w-5 h-5" />
                    Activity Details
                  </h3>
                  <p className="text-xs text-slate-400 font-mono mt-0.5">
                    Date: {selectedDateStr}
                  </p>
                </div>

                <button 
                  onClick={() => setSelectedDateStr(null)}
                  className="text-slate-400 hover:text-white p-1 rounded-lg hover:bg-slate-800 transition-colors"
                >
                  <X size={20} />
                </button>
              </div>

              {/* Activity Timeline List */}
              <div className="space-y-4">
                {selectedDayActivities.length > 0 ? (
                  selectedDayActivities.map((act, i) => (
                    <div key={i} className="bg-slate-800/60 border border-slate-700/60 rounded-xl p-4 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold ${
                          act.type === "EMAIL_SENT"
                            ? "bg-emerald-950 text-emerald-400 border border-emerald-800"
                            : act.type === "HR_ENRICHED"
                            ? "bg-indigo-950 text-indigo-400 border border-indigo-800"
                            : "bg-blue-950 text-blue-400 border border-blue-800"
                        }`}>
                          {act.type === "EMAIL_SENT" && <Mail size={12} />}
                          {act.type === "HR_ENRICHED" && <UserCheck size={12} />}
                          {act.type === "JOB_SCRAPED" && <Briefcase size={12} />}
                          {act.type}
                        </span>

                        <span className="text-xs font-mono text-slate-400 flex items-center gap-1">
                          <Clock size={12} />
                          {formatTime(act.timestamp)}
                        </span>
                      </div>

                      <h4 className="font-bold text-white text-sm">{act.title}</h4>
                      <p className="text-xs text-slate-300 leading-relaxed">{act.description}</p>

                      {/* Metadata Card */}
                      {act.metadata && Object.keys(act.metadata).length > 0 && (
                        <div className="mt-3 bg-slate-900/80 p-3 rounded-lg border border-slate-800 text-xs space-y-1 font-mono text-slate-300">
                          {act.metadata.recipientEmail && (
                            <p><span className="text-slate-500">Recipient:</span> {act.metadata.recipientEmail}</p>
                          )}
                          {act.metadata.company && (
                            <p><span className="text-slate-500">Company:</span> {act.metadata.company}</p>
                          )}
                          {act.metadata.jobTitle && (
                            <p><span className="text-slate-500">Job Role:</span> {act.metadata.jobTitle}</p>
                          )}
                          {act.metadata.subject && (
                            <p><span className="text-slate-500">Subject:</span> {act.metadata.subject}</p>
                          )}
                          {act.metadata.messageId && (
                            <p className="text-[10px] text-slate-500 truncate">ID: {act.metadata.messageId}</p>
                          )}
                        </div>
                      )}
                    </div>
                  ))
                ) : (
                  <div className="text-center py-12 text-slate-400 text-sm space-y-2">
                    <Info className="w-8 h-8 text-slate-600 mx-auto" />
                    <p>No activity recorded for this date.</p>
                  </div>
                )}
              </div>
            </div>

            <div className="border-t border-slate-800 pt-4 mt-6">
              <button
                onClick={() => setSelectedDateStr(null)}
                className="w-full bg-slate-800 hover:bg-slate-700 text-slate-200 py-2.5 rounded-xl text-xs font-semibold transition-colors"
              >
                Close Drawer
              </button>
            </div>

          </div>
        </div>
      )}

    </div>
  );
}
