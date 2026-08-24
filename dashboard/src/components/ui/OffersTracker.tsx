"use client";

import { useState, useEffect } from "react";
import { 
  Briefcase, Calendar, DollarSign, Clock, ExternalLink, 
  CheckCircle2, AlertTriangle, XCircle, ChevronDown, 
  ChevronUp, Mail, RefreshCw, MessageSquare
} from "lucide-react";
import toast from "react-hot-toast";

export default function OffersTracker() {
  const [offers, setOffers] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [filter, setFilter] = useState<string>("ALL");
  const [expandedOfferId, setExpandedOfferId] = useState<string | null>(null);

  useEffect(() => {
    fetchOffers();
  }, [filter]);

  const fetchOffers = async () => {
    setIsLoading(true);
    try {
      const url = filter === "ALL" ? "/api/offers" : `/api/offers?intent=${filter}`;
      const res = await fetch(url);
      if (res.ok) {
        const data = await res.json();
        setOffers(data.offers || []);
      } else {
        toast.error("Failed to load recruitment replies.");
      }
    } catch (e) {
      console.error(e);
      toast.error("Error loading offers.");
    } finally {
      setIsLoading(false);
    }
  };

  const toggleExpand = (id: string) => {
    setExpandedOfferId(expandedOfferId === id ? null : id);
  };

  const getIntentStyle = (intent: string) => {
    switch (intent) {
      case "OFFER":
        return {
          bg: "bg-emerald-500/10 border-emerald-500/20 text-emerald-400",
          label: "Job Offer",
          icon: <CheckCircle2 className="w-4 h-4 text-emerald-400" />
        };
      case "INTERVIEW_INVITE":
        return {
          bg: "bg-amber-500/10 border-amber-500/20 text-amber-400",
          label: "Interview Invite",
          icon: <Calendar className="w-4 h-4 text-amber-400" />
        };
      case "REJECTION":
        return {
          bg: "bg-rose-500/10 border-rose-500/20 text-rose-400",
          label: "Rejection",
          icon: <XCircle className="w-4 h-4 text-rose-400" />
        };
      default:
        return {
          bg: "bg-slate-500/10 border-slate-500/20 text-slate-400",
          label: "Update",
          icon: <Mail className="w-4 h-4 text-slate-400" />
        };
    }
  };

  return (
    <div className="bg-slate-900/80 border border-slate-800/80 rounded-3xl p-6 shadow-xl space-y-6">
      
      {/* Header and Filters */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 border-b border-slate-800 pb-4">
        <div>
          <h2 className="text-lg font-bold text-white tracking-tight flex items-center gap-2">
            Inbox Correspondence Tracker
            <span className="px-2 py-0.5 rounded-full bg-indigo-500/10 border border-indigo-500/20 text-[10px] font-bold text-indigo-400">
              {offers.length} Parsed
            </span>
          </h2>
          <p className="text-xs text-slate-400">Review job offers, interview loops, and recruitment updates matched by AI.</p>
        </div>

        <div className="flex items-center gap-2 self-stretch sm:self-auto overflow-x-auto pb-1 sm:pb-0">
          <button 
            onClick={() => fetchOffers()}
            className="p-1.5 bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 rounded-xl transition-all active:scale-95 mr-2"
            title="Refresh"
          >
            <RefreshCw size={14} className={isLoading ? "animate-spin" : ""} />
          </button>
          
          <div className="bg-slate-950 p-1 border border-slate-800 rounded-2xl flex gap-1 text-[11px] font-semibold shrink-0">
            <button 
              onClick={() => setFilter("ALL")}
              className={`px-3 py-1.5 rounded-xl transition-all ${filter === "ALL" ? "bg-indigo-600 text-white" : "text-slate-400 hover:text-slate-200"}`}
            >
              All
            </button>
            <button 
              onClick={() => setFilter("OFFER")}
              className={`px-3 py-1.5 rounded-xl transition-all ${filter === "OFFER" ? "bg-emerald-600 text-white" : "text-slate-400 hover:text-slate-200"}`}
            >
              Offers
            </button>
            <button 
              onClick={() => setFilter("INTERVIEW_INVITE")}
              className={`px-3 py-1.5 rounded-xl transition-all ${filter === "INTERVIEW_INVITE" ? "bg-amber-600 text-white" : "text-slate-400 hover:text-slate-200"}`}
            >
              Interviews
            </button>
            <button 
              onClick={() => setFilter("REJECTION")}
              className={`px-3 py-1.5 rounded-xl transition-all ${filter === "REJECTION" ? "bg-rose-600 text-white" : "text-slate-400 hover:text-slate-200"}`}
            >
              Rejections
            </button>
          </div>
        </div>
      </div>

      {/* Main List */}
      {isLoading ? (
        <div className="p-8 text-center text-slate-400 text-xs font-mono">Loading correspondence data...</div>
      ) : offers.length === 0 ? (
        <div className="p-12 border border-dashed border-slate-800 rounded-3xl text-center space-y-2">
          <Mail className="mx-auto text-slate-600 w-8 h-8" />
          <h3 className="text-slate-300 font-bold text-sm">No correspondence found</h3>
          <p className="text-xs text-slate-500 max-w-sm mx-auto">
            Once you poll your inbox or configure OAuth, AI-matched recruiter replies will show up here.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {offers.map((item) => {
            const isExpanded = expandedOfferId === item._id;
            const intent = getIntentStyle(item.classification?.intent);
            const formattedDate = new Date(item.dateReceived).toLocaleDateString("en-US", {
              month: "short",
              day: "numeric",
              hour: "2-digit",
              minute: "2-digit"
            });
            
            return (
              <div 
                key={item._id} 
                className={`border border-slate-800 rounded-2xl overflow-hidden transition-all bg-slate-950/40 hover:bg-slate-950/70`}
              >
                
                {/* Primary Card View */}
                <div 
                  onClick={() => toggleExpand(item._id)}
                  className="p-4 sm:p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 cursor-pointer select-none"
                >
                  
                  {/* Subject & Company info */}
                  <div className="space-y-1.5 flex-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={`px-2.5 py-0.5 border rounded-full text-[10px] font-bold flex items-center gap-1 ${intent.bg}`}>
                        {intent.icon}
                        {intent.label}
                      </span>
                      
                      <span className="text-[10px] text-slate-500 font-mono">{formattedDate}</span>
                    </div>

                    <h3 className="text-sm font-bold text-white tracking-tight truncate">
                      {item.subject}
                    </h3>
                    
                    <div className="flex items-center gap-1 text-xs text-slate-400">
                      <span className="font-semibold text-slate-200">
                        {item.classification?.company_name || item.fromName || "Unknown Recruiter"}
                      </span>
                      <span>•</span>
                      <span className="truncate max-w-[200px]" title={item.fromAddress}>
                        {item.fromAddress}
                      </span>
                    </div>
                  </div>

                  {/* Matched Job & Expand Arrow */}
                  <div className="flex items-center gap-4 w-full sm:w-auto shrink-0 justify-between sm:justify-end border-t border-slate-900 pt-3 sm:pt-0 sm:border-0">
                    {item.job ? (
                      <div className="text-left sm:text-right">
                        <p className="text-[10px] font-bold text-indigo-400 uppercase tracking-wider flex items-center gap-1 sm:justify-end">
                          <Briefcase size={10} /> Matched Application
                        </p>
                        <h4 className="text-xs font-bold text-slate-200 truncate max-w-[180px]">
                          {item.job.Title}
                        </h4>
                        <p className="text-[10px] text-slate-500">{item.job.Company}</p>
                      </div>
                    ) : (
                      <div className="text-left sm:text-right">
                        <p className="text-[10px] font-semibold text-slate-500 uppercase tracking-wider">Unmatched Thread</p>
                        <p className="text-xs text-slate-400 italic">Domain / fuzzy scan match</p>
                      </div>
                    )}
                    
                    <button className="text-slate-500 hover:text-slate-300">
                      {isExpanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                    </button>
                  </div>
                </div>

                {/* Expanded Details Drawer */}
                {isExpanded && (
                  <div className="border-t border-slate-900 bg-slate-950/60 p-4 sm:p-5 space-y-4 text-xs font-sans">
                    
                    {/* Grid highlights */}
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                      
                      {/* Intent Summary */}
                      <div className="bg-slate-900/50 border border-slate-800 p-3.5 rounded-xl space-y-1">
                        <span className="text-[9px] font-bold text-slate-500 uppercase tracking-wider flex items-center gap-1">
                          <MessageSquare size={11} /> AI Decision Reasoning
                        </span>
                        <p className="text-slate-300 font-medium leading-relaxed">
                          {item.classification?.summary || "No description provided."}
                        </p>
                        <div className="text-[10px] text-slate-500">
                          Confidence Level: {(item.classification?.confidence_score * 100).toFixed(0)}%
                        </div>
                      </div>

                      {/* Offer Details if OFFER */}
                      {item.classification?.intent === "OFFER" && (
                        <div className="bg-emerald-950/20 border border-emerald-900/40 p-3.5 rounded-xl space-y-2">
                          <span className="text-[9px] font-bold text-emerald-400 uppercase tracking-wider flex items-center gap-1">
                            <DollarSign size={11} /> Offer Details
                          </span>
                          <div className="space-y-1 text-slate-200">
                            <div>
                              Salary Mentioned: <span className="font-bold text-emerald-400">{item.classification?.parsedDetails?.salary || item.classification?.salary_mentioned || "Not specified"}</span>
                            </div>
                            <div className="flex items-center gap-1">
                              <Clock size={12} className="text-slate-400" /> 
                              Response Deadline: <span className="font-semibold text-slate-300">{item.classification?.parsedDetails?.deadline || item.classification?.deadline_to_respond || "Not specified"}</span>
                            </div>
                          </div>
                        </div>
                      )}

                      {/* Application Reference if job exists */}
                      {item.job && (
                        <div className="bg-slate-900/50 border border-slate-800 p-3.5 rounded-xl flex flex-col justify-between">
                          <div className="space-y-1">
                            <span className="text-[9px] font-bold text-indigo-400 uppercase tracking-wider">Application Tracking</span>
                            <div className="font-semibold text-slate-200">Status: {item.job.Status}</div>
                          </div>
                          {item.job.ReferenceURL && (
                            <a 
                              href={item.job.ReferenceURL} 
                              target="_blank" 
                              rel="noreferrer"
                              className="text-[10px] text-indigo-400 hover:text-indigo-300 flex items-center gap-1 font-semibold mt-2"
                            >
                              View Job Post <ExternalLink size={10} />
                            </a>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Email Text Snippet */}
                    <div className="space-y-1.5">
                      <span className="text-[9px] font-bold text-slate-500 uppercase tracking-wider">Email Content Snippet</span>
                      <div className="bg-slate-950 border border-slate-900/80 p-4 rounded-xl text-slate-400 font-mono text-[11px] leading-relaxed max-h-60 overflow-y-auto whitespace-pre-wrap">
                        {item.bodySnippet}
                      </div>
                    </div>

                  </div>
                )}
                
              </div>
            );
          })}
        </div>
      )}

    </div>
  );
}
