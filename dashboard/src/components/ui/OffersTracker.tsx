"use client";

import { useState } from "react";
import { 
  Briefcase, Calendar, DollarSign, Clock, ExternalLink, 
  CheckCircle2, XCircle, ChevronDown, 
  ChevronUp, Mail, RefreshCw, MessageSquare
} from "lucide-react";
import { useGetOffersQuery } from "@/lib/store/api/offersApi";

export default function OffersTracker() {
  const { data: offersData, isLoading, refetch: fetchOffers } = useGetOffersQuery();
  const [filter, setFilter] = useState<string>("ALL");
  const [expandedOfferId, setExpandedOfferId] = useState<string | null>(null);

  const rawOffers = offersData?.offers || [];
  const offers = filter === "ALL" 
    ? rawOffers 
    : rawOffers.filter((o: any) => o.classification?.intent === filter || o.status === filter);

  const toggleExpand = (id: string) => {
    setExpandedOfferId(expandedOfferId === id ? null : id);
  };

  const getIntentStyle = (intent: string) => {
    switch (intent) {
      case "OFFER":
        return {
          bg: "bg-emerald-950/40 border-emerald-800/40 text-emerald-400",
          label: "Job offer",
          icon: <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
        };
      case "INTERVIEW_INVITE":
        return {
          bg: "bg-amber-950/40 border-amber-800/40 text-amber-400",
          label: "Interview invite",
          icon: <Calendar className="w-3.5 h-3.5 text-amber-400" />
        };
      case "REJECTION":
        return {
          bg: "bg-rose-950/40 border-rose-800/40 text-rose-400",
          label: "Rejection",
          icon: <XCircle className="w-3.5 h-3.5 text-rose-400" />
        };
      default:
        return {
          bg: "bg-white/[0.04] border-white/[0.08] text-slate-300",
          label: "Update",
          icon: <Mail className="w-3.5 h-3.5 text-slate-400" />
        };
    }
  };

  return (
    <div className="bg-[var(--surface)] border border-[var(--border-hairline)] rounded-xl p-4 sm:p-5 shadow-sm space-y-4">
      
      {/* Header and Filters */}
      <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-3 border-b border-white/[0.06] pb-3">
        <div>
          <h2 className="text-sm font-semibold text-white tracking-tight flex items-center gap-2">
            Correspondence tracker
            <span className="px-2 py-0.5 rounded-md bg-white/[0.04] border border-white/[0.08] text-[10px] font-mono text-slate-300">
              {offers.length} parsed
            </span>
          </h2>
          <p className="text-xs text-slate-500">Recruiter responses, interview loops, and offer threads.</p>
        </div>

        <div className="flex flex-wrap items-center gap-2 min-w-0 max-w-full">
          <button 
            onClick={() => fetchOffers()}
            className="p-1.5 bg-white/[0.04] hover:bg-white/[0.08] text-slate-300 border border-white/[0.08] rounded-lg transition-colors"
            title="Refresh"
          >
            <RefreshCw size={13} className={isLoading ? "animate-spin" : ""} />
          </button>
          
          <div className="bg-black/20 p-1 border border-white/[0.06] rounded-lg flex flex-wrap gap-1 text-xs font-medium min-w-0">
            <button 
              onClick={() => setFilter("ALL")}
              className={`px-2.5 py-1 rounded-md transition-colors ${filter === "ALL" ? "bg-white/[0.08] text-white border border-white/[0.1]" : "text-slate-400 hover:text-slate-200 border border-transparent"}`}
            >
              All
            </button>
            <button 
              onClick={() => setFilter("OFFER")}
              className={`px-2.5 py-1 rounded-md transition-colors ${filter === "OFFER" ? "bg-white/[0.08] text-white border border-white/[0.1]" : "text-slate-400 hover:text-slate-200 border border-transparent"}`}
            >
              Offers
            </button>
            <button 
              onClick={() => setFilter("INTERVIEW_INVITE")}
              className={`px-2.5 py-1 rounded-md transition-colors ${filter === "INTERVIEW_INVITE" ? "bg-white/[0.08] text-white border border-white/[0.1]" : "text-slate-400 hover:text-slate-200 border border-transparent"}`}
            >
              Interviews
            </button>
            <button 
              onClick={() => setFilter("REJECTION")}
              className={`px-2.5 py-1 rounded-md transition-colors ${filter === "REJECTION" ? "bg-white/[0.08] text-white border border-white/[0.1]" : "text-slate-400 hover:text-slate-200 border border-transparent"}`}
            >
              Rejections
            </button>
          </div>
        </div>
      </div>

      {/* Main List */}
      {isLoading ? (
        <div className="p-8 text-center text-slate-500 text-xs font-mono">Loading correspondence data...</div>
      ) : offers.length === 0 ? (
        <div className="p-10 border border-dashed border-white/[0.08] rounded-xl text-center space-y-2">
          <Mail className="mx-auto text-slate-600 w-6 h-6" />
          <h3 className="text-slate-300 font-medium text-xs">No correspondence found</h3>
          <p className="text-xs text-slate-500 max-w-sm mx-auto">
            Once you poll your inbox or configure OAuth, AI-matched recruiter replies will show up here.
          </p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {offers.map((item) => {
            const isExpanded = expandedOfferId === item._id;
            const intent = getIntentStyle(item.classification?.intent || "");
            const formattedDate = new Date(item.dateReceived || item.dateAdded || Date.now()).toLocaleDateString("en-US", {
              month: "short",
              day: "numeric",
              hour: "2-digit",
              minute: "2-digit"
            });
            
            return (
              <div 
                key={item._id} 
                className="border border-white/[0.06] rounded-lg overflow-hidden transition-colors bg-black/20 hover:bg-black/30"
              >
                
                {/* Primary Card View */}
                <div 
                  onClick={() => item._id && toggleExpand(item._id)}
                  className="p-3.5 sm:p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 cursor-pointer select-none"
                >
                  
                  {/* Subject & Company info */}
                  <div className="space-y-1 flex-1 min-w-0 w-full">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={`px-2 py-0.5 border rounded-md text-[10px] font-mono flex items-center gap-1 ${intent.bg}`}>
                        {intent.icon}
                        {intent.label}
                      </span>
                      
                      <span className="text-[10px] text-slate-500 font-mono">{formattedDate}</span>
                    </div>

                    <h3 className="text-xs font-semibold text-white tracking-tight truncate" title={item.subject}>
                      {item.subject}
                    </h3>
                    
                    <div className="flex items-center gap-1.5 text-xs text-slate-400">
                      <span className="font-medium text-slate-200">
                        {item.classification?.company_name || item.fromName || "Unknown recruiter"}
                      </span>
                      <span>•</span>
                      <span className="truncate max-w-[200px] text-slate-500 font-mono text-[11px]" title={item.fromAddress}>
                        {item.fromAddress}
                      </span>
                    </div>
                  </div>

                  {/* Matched Job & Expand Arrow */}
                  <div className="flex items-center gap-3 w-full sm:w-auto shrink-0 justify-between sm:justify-end border-t border-white/[0.04] pt-2.5 sm:pt-0 sm:border-0">
                    {item.job ? (
                      <div className="text-left sm:text-right">
                        <p className="text-[10px] font-mono text-slate-500 flex items-center gap-1 sm:justify-end">
                          <Briefcase size={10} /> Matched role
                        </p>
                        <h4 className="text-xs font-medium text-slate-200 truncate max-w-[180px]">
                          {item.job.Title}
                        </h4>
                        <p className="text-[10px] text-slate-500 font-mono">{item.job.Company}</p>
                      </div>
                    ) : (
                      <div className="text-left sm:text-right">
                        <p className="text-[10px] font-mono text-slate-500">Unmatched thread</p>
                        <p className="text-[11px] text-slate-500 italic">Domain / fuzzy match</p>
                      </div>
                    )}
                    
                    <button className="text-slate-500 hover:text-slate-300">
                      {isExpanded ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
                    </button>
                  </div>
                </div>

                {/* Expanded Details Drawer */}
                {isExpanded && (
                  <div className="border-t border-white/[0.06] bg-black/30 p-4 sm:p-5 space-y-4 text-xs">
                    
                    {/* Grid highlights */}
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                      
                      {/* Intent Summary */}
                      <div className="bg-white/[0.02] border border-white/[0.06] p-3.5 rounded-lg space-y-1.5">
                        <span className="text-xs font-medium text-slate-400 flex items-center gap-1.5">
                          <MessageSquare size={12} className="text-slate-400" /> Decision reasoning
                        </span>
                        <p className="text-slate-300 leading-relaxed">
                          {item.classification?.summary || "No description provided."}
                        </p>
                        <div className="text-[11px] text-slate-400 font-mono tabular-nums">
                          Confidence: {(item.classification?.confidence_score * 100).toFixed(0)}%
                        </div>
                      </div>

                      {/* Offer Details if OFFER */}
                      {item.classification?.intent === "OFFER" && (
                        <div className="bg-emerald-500/[0.05] border border-emerald-500/20 p-3.5 rounded-lg space-y-2">
                          <span className="text-xs font-medium text-emerald-400 flex items-center gap-1.5">
                            <DollarSign size={12} /> Offer details
                          </span>
                          <div className="space-y-1 text-slate-300">
                            <div>
                              Salary: <span className="font-mono text-emerald-300 tabular-nums">{item.classification?.parsedDetails?.salary || item.classification?.salary_mentioned || "Not specified"}</span>
                            </div>
                            <div className="flex items-center gap-1">
                              <Clock size={12} className="text-slate-400" /> 
                              Deadline: <span className="font-mono text-slate-300">{item.classification?.parsedDetails?.deadline || item.classification?.deadline_to_respond || "Not specified"}</span>
                            </div>
                          </div>
                        </div>
                      )}

                      {/* Application Reference if job exists */}
                      {item.job && (
                        <div className="bg-white/[0.02] border border-white/[0.06] p-3.5 rounded-lg flex flex-col justify-between">
                          <div className="space-y-1">
                            <span className="text-xs font-medium text-slate-400">Application tracking</span>
                            <div className="text-slate-200 font-mono text-[11px]">Status: {item.job.Status}</div>
                          </div>
                          {item.job.ReferenceURL && (
                            <a 
                              href={item.job.ReferenceURL} 
                              target="_blank" 
                              rel="noreferrer"
                              className="text-xs text-blue-400 hover:text-blue-300 flex items-center gap-1 font-medium mt-2"
                            >
                              View job post <ExternalLink size={11} />
                            </a>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Email Text Snippet */}
                    <div className="space-y-1.5">
                      <span className="text-xs font-medium text-slate-400">Email content snippet</span>
                      <div className="bg-black/40 border border-white/[0.06] p-3.5 rounded-lg text-slate-300 font-mono text-[11px] leading-relaxed max-h-60 overflow-y-auto whitespace-pre-wrap">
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
