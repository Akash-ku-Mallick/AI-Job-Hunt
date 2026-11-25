"use client";

import { useState } from "react";
import Link from "next/link";
import {
  Search,
  Filter,
  Calendar,
  Building2,
  User,
  ArrowRight,
  MessageSquare,
  Sparkles,
  X,
  Mail,
  FileCheck,
  Send,
  Layers,
  Clock,
  CheckCircle2,
} from "lucide-react";
import { useGetReferralHistoryQuery } from "@/lib/store/api/referralApi";

export default function ReferralHistoryTab() {
  const { data, isLoading } = useGetReferralHistoryQuery();
  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("all");

  const referrals = data?.referrals || [];

  const filteredReferrals = referrals.filter((item) => {
    const matchesSearch =
      item.company.toLowerCase().includes(searchTerm.toLowerCase()) ||
      item.jobTitle.toLowerCase().includes(searchTerm.toLowerCase()) ||
      (item.refereeProfile?.name || "").toLowerCase().includes(searchTerm.toLowerCase());

    const matchesStatus =
      statusFilter === "all" ? true : item.status.toLowerCase() === statusFilter.toLowerCase();

    return matchesSearch && matchesStatus;
  });

  // Calculate high-level stats
  const totalCount = referrals.length;
  const scrappedCount = referrals.filter((r) => r.status === "Scrapped").length;
  const reachedCount = referrals.filter((r) => r.status === "Reached").length;
  const followedCount = referrals.filter((r) => r.status === "Followed Back").length;

  const getStatusBadge = (status: string) => {
    switch (status) {
      case "Reached":
        return {
          container: "bg-sky-500/10 border-sky-500/30 text-sky-300",
          dot: "bg-sky-400",
          label: "Reached",
        };
      case "Followed Back":
        return {
          container: "bg-emerald-500/10 border-emerald-500/30 text-emerald-300",
          dot: "bg-emerald-400 animate-pulse",
          label: "Followed Back",
        };
      case "Scrapped":
      default:
        return {
          container: "bg-amber-500/10 border-amber-500/30 text-amber-300",
          dot: "bg-amber-400",
          label: "Draft Pitch",
        };
    }
  };

  const getInitials = (name?: string) => {
    if (!name) return "REF";
    return name
      .split(" ")
      .map((n) => n[0])
      .join("")
      .substring(0, 2)
      .toUpperCase();
  };

  if (isLoading) {
    return (
      <div className="space-y-6 animate-pulse">
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-20 bg-slate-900/80 rounded-2xl border border-slate-800" />
          ))}
        </div>
        <div className="h-14 bg-slate-900/80 rounded-2xl border border-slate-800" />
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-64 bg-slate-900/80 rounded-2xl border border-slate-800" />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Quick Metrics Bar */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="bg-slate-900/80 border border-slate-800/80 rounded-2xl p-4 shadow-lg backdrop-blur-sm flex items-center gap-3.5">
          <div className="p-3 rounded-xl bg-indigo-500/10 border border-indigo-500/20 text-indigo-400">
            <Layers className="w-5 h-5" />
          </div>
          <div>
            <p className="text-xs font-semibold text-slate-400">Total Referrals</p>
            <p className="text-xl font-black text-white tracking-tight">{totalCount}</p>
          </div>
        </div>

        <div className="bg-slate-900/80 border border-slate-800/80 rounded-2xl p-4 shadow-lg backdrop-blur-sm flex items-center gap-3.5">
          <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/20 text-amber-400">
            <Clock className="w-5 h-5" />
          </div>
          <div>
            <p className="text-xs font-semibold text-slate-400">Draft Pitches</p>
            <p className="text-xl font-black text-amber-300 tracking-tight">{scrappedCount}</p>
          </div>
        </div>

        <div className="bg-slate-900/80 border border-slate-800/80 rounded-2xl p-4 shadow-lg backdrop-blur-sm flex items-center gap-3.5">
          <div className="p-3 rounded-xl bg-sky-500/10 border border-sky-500/20 text-sky-400">
            <Send className="w-5 h-5" />
          </div>
          <div>
            <p className="text-xs font-semibold text-slate-400">Outreach Sent</p>
            <p className="text-xl font-black text-sky-300 tracking-tight">{reachedCount}</p>
          </div>
        </div>

        <div className="bg-slate-900/80 border border-slate-800/80 rounded-2xl p-4 shadow-lg backdrop-blur-sm flex items-center gap-3.5">
          <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-400">
            <CheckCircle2 className="w-5 h-5" />
          </div>
          <div>
            <p className="text-xs font-semibold text-slate-400">Followed Back</p>
            <p className="text-xl font-black text-emerald-300 tracking-tight">{followedCount}</p>
          </div>
        </div>
      </div>

      {/* Search & High-Contrast Filter Bar */}
      <div className="flex flex-col md:flex-row gap-4 justify-between items-center bg-slate-900/90 border border-slate-800 rounded-2xl p-4 shadow-xl backdrop-blur-md">
        <div className="relative w-full md:w-96">
          <Search className="absolute left-3.5 top-3 w-4 h-4 text-slate-400" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Search by company, title, or referee name..."
            className="w-full bg-slate-950 border border-slate-800 rounded-xl pl-10 pr-9 py-2.5 text-xs font-medium text-slate-100 focus:outline-none focus:border-teal-500/80 transition-all placeholder:text-slate-500"
          />
          {searchTerm && (
            <button
              onClick={() => setSearchTerm("")}
              className="absolute right-3 top-3 text-slate-400 hover:text-white transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        <div className="flex items-center gap-2.5 w-full md:w-auto">
          <Filter className="w-4 h-4 text-slate-400" />
          <div className="flex items-center gap-1 bg-slate-950 p-1.5 rounded-xl border border-slate-800/80">
            {[
              { id: "all", label: "All" },
              { id: "scrapped", label: "Draft" },
              { id: "reached", label: "Reached" },
              { id: "followed back", label: "Followed Back" },
            ].map((st) => {
              const isActive = statusFilter === st.id;
              return (
                <button
                  key={st.id}
                  onClick={() => setStatusFilter(st.id)}
                  className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                    isActive
                      ? "bg-teal-600 text-white shadow-md shadow-teal-600/30"
                      : "text-slate-300 hover:text-white hover:bg-slate-800/60"
                  }`}
                >
                  {st.label}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Referrals Cards Grid */}
      {filteredReferrals.length === 0 ? (
        <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-12 text-center text-slate-400 space-y-4 shadow-xl">
          <div className="w-12 h-12 rounded-2xl bg-teal-500/10 border border-teal-500/20 text-teal-400 flex items-center justify-center mx-auto">
            <Sparkles className="w-6 h-6" />
          </div>
          <div className="space-y-1">
            <h3 className="text-base font-bold text-slate-200">No referral records found</h3>
            <p className="text-xs text-slate-400 max-w-sm mx-auto">
              {searchTerm || statusFilter !== "all"
                ? "Try clearing your search query or selecting a different status filter."
                : "Get started by generating your first referral pitch and analyzing referee profiles."}
            </p>
          </div>
          {searchTerm || statusFilter !== "all" ? (
            <button
              onClick={() => {
                setSearchTerm("");
                setStatusFilter("all");
              }}
              className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold rounded-xl transition-all"
            >
              Reset Filters
            </button>
          ) : (
            <Link
              href="/referral-program"
              className="inline-flex items-center gap-2 px-5 py-2.5 bg-teal-600 hover:bg-teal-500 text-white text-xs font-bold rounded-xl shadow-lg shadow-teal-600/30 transition-all"
            >
              <Sparkles className="w-4 h-4" />
              <span>Create First Referral</span>
            </Link>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {filteredReferrals.map((item) => {
            const badge = getStatusBadge(item.status);
            const refereeName = item.refereeProfile?.name || "LinkedIn Contact";
            const refereeHeadline = item.refereeProfile?.headline || "Professional";

            return (
              <div
                key={item._id}
                className="bg-slate-900/90 border border-slate-800/90 hover:border-teal-500/50 rounded-2xl p-5 shadow-xl hover:shadow-2xl hover:shadow-teal-500/5 transition-all duration-300 flex flex-col justify-between group relative overflow-hidden"
              >
                <div className="space-y-4">
                  {/* Top Bar: Status Badge & Date */}
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold border transition-colors ${badge.container}`}
                    >
                      <span className={`w-1.5 h-1.5 rounded-full ${badge.dot}`} />
                      {badge.label}
                    </span>

                    <span className="text-[11px] text-slate-400 font-medium flex items-center gap-1.5">
                      <Calendar className="w-3.5 h-3.5 text-slate-500" />
                      {new Date(item.updatedAt || item.createdAt).toLocaleDateString(undefined, {
                        month: "short",
                        day: "numeric",
                        year: "numeric",
                      })}
                    </span>
                  </div>

                  {/* Header: Title & Company */}
                  <div>
                    <h3 className="text-base font-bold text-white group-hover:text-teal-300 transition-colors line-clamp-1">
                      {item.jobTitle}
                    </h3>
                    <div className="inline-flex items-center gap-1.5 mt-1.5 text-xs font-semibold text-teal-400 bg-slate-950/80 px-2.5 py-1 rounded-lg border border-slate-800/80">
                      <Building2 className="w-3.5 h-3.5 text-teal-400" />
                      <span>{item.company}</span>
                    </div>
                  </div>

                  {/* Referee Info Container */}
                  <div className="bg-slate-950/90 p-3.5 rounded-xl border border-slate-800/80 space-y-2">
                    <div className="flex items-center gap-2.5">
                      <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-teal-500 to-cyan-600 text-white flex items-center justify-center text-xs font-extrabold shadow-sm shrink-0">
                        {getInitials(refereeName)}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-bold text-slate-100 truncate">{refereeName}</p>
                        <p className="text-[11px] text-slate-400 line-clamp-1">{refereeHeadline}</p>
                      </div>
                    </div>

                    {item.refereeProfile?.scrapedEmail && (
                      <div className="flex items-center gap-1.5 text-[11px] text-teal-300 bg-teal-500/10 px-2.5 py-1 rounded-md border border-teal-500/20 font-mono">
                        <Mail className="w-3 h-3 text-teal-400 shrink-0" />
                        <span className="truncate">{item.refereeProfile.scrapedEmail}</span>
                      </div>
                    )}

                    {item.referralFlow?.flowType && (
                      <div className="flex items-center gap-1.5 text-[10px] text-slate-400">
                        <FileCheck className="w-3 h-3 text-slate-500 shrink-0" />
                        <span>
                          {item.referralFlow.flowType === "candidate_apply_required"
                            ? "Candidate Apply Required"
                            : "Direct Referee Portal"}
                        </span>
                      </div>
                    )}
                  </div>
                </div>

                {/* Footer: Chat Count & Open Workspace Link */}
                <div className="pt-4 border-t border-slate-800/80 mt-4 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-xs text-slate-400 font-medium">
                    <MessageSquare className="w-3.5 h-3.5 text-slate-400" />
                    <span>{item.chatHistory?.length || 0} messages</span>
                  </div>

                  <Link
                    href={`/referral-program/${item._id}`}
                    className="inline-flex items-center gap-1.5 text-xs font-bold text-teal-300 bg-teal-500/10 hover:bg-teal-500/20 border border-teal-500/30 hover:border-teal-500/60 px-3.5 py-1.5 rounded-xl transition-all shadow-sm group-hover:shadow-teal-500/10"
                  >
                    <span>Open Session</span>
                    <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform text-teal-400" />
                  </Link>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
