"use client";

import React, { useState, useEffect } from "react";
import {
  Building2,
  Search,
  ShieldAlert,
  ShieldCheck,
  Ban,
  CheckCircle2,
  AlertTriangle,
  HelpCircle,
  Briefcase,
  Layers,
} from "lucide-react";
import toast from "react-hot-toast";
import { CompanyAnalyticsResponse, CompanyDetailedItem } from "@/lib/analytics/aggregations";
import { useConfirm } from "@/components/ui/ConfirmModalProvider";

interface CompanySpamTableProps {
  range: string;
  startDate?: string;
  endDate?: string;
}

export default function CompanySpamTable({
  range,
  startDate,
  endDate,
}: CompanySpamTableProps) {
  const [data, setData] = useState<CompanyAnalyticsResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [searchTerm, setSearchTerm] = useState<string>("");
  const [activeTier, setActiveTier] = useState<string>("ALL");
  const [blacklistingCompany, setBlacklistingCompany] = useState<string | null>(null);
  const confirm = useConfirm();

  const fetchCompanies = () => {
    let url = `/api/analytics/companies?range=${range}`;
    if (range === "custom" && startDate && endDate) {
      url += `&startDate=${startDate}&endDate=${endDate}`;
    }
    setLoading(true);
    fetch(url)
      .then((r) => r.json())
      .then((json) => {
        if (json.success && json.data) setData(json.data);
      })
      .catch((err) => console.error("Error fetching company analytics:", err))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    fetchCompanies();
  }, [range, startDate, endDate]);

  const handleBlacklist = async (companyName: string) => {
    if (!companyName) return;
    const ok = await confirm({
      title: "Blacklist Employer",
      description: "Active and future listings from this employer will be filtered out and marked as blacklisted.",
      entityName: companyName,
      confirmText: "Blacklist Employer",
      cancelText: "Cancel",
      variant: "danger",
    });
    if (!ok) return;

    setBlacklistingCompany(companyName);
    try {
      const res = await fetch("/api/jobs/blacklist", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ companyName }),
      });
      const json = await res.json();
      if (res.ok && (json.success || json.message)) {
        toast.success(`'${companyName}' blacklisted successfully`);
        // Update local state to show as blacklisted
        setData((prev) => {
          if (!prev) return prev;
          return {
            ...prev,
            summary: {
              ...prev.summary,
              blacklistedCount: prev.summary.blacklistedCount + 1,
            },
            companies: prev.companies.map((c) =>
              c.companyName.toLowerCase() === companyName.toLowerCase() ||
              c.normalizedCompany === companyName.toLowerCase()
                ? { ...c, isBlacklisted: true }
                : c
            ),
          };
        });
      } else {
        throw new Error(json.error || "Failed to blacklist company");
      }
    } catch (err: any) {
      toast.error(err.message || "Failed to blacklist company");
    } finally {
      setBlacklistingCompany(null);
    }
  };

  if (loading && !data) {
    return (
      <div className="py-24 text-center text-slate-500 font-mono text-xs">
        Evaluating company quality, agency profiles and spam patterns...
      </div>
    );
  }

  if (!data) return null;

  const filteredCompanies = data.companies.filter((c) => {
    const matchesSearch =
      c.companyName.toLowerCase().includes(searchTerm.toLowerCase()) ||
      c.normalizedCompany.toLowerCase().includes(searchTerm.toLowerCase());

    if (!matchesSearch) return false;

    if (activeTier === "ALL") return true;
    if (activeTier === "BLACKLISTED") return c.isBlacklisted;
    return c.classification.tier === activeTier;
  });

  return (
    <div className="space-y-6">
      {/* 6-Column Intelligence Summary Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        <button
          onClick={() => setActiveTier("ALL")}
          className={`p-3.5 rounded-lg border text-left transition-all ${
            activeTier === "ALL"
              ? "bg-blue-600/10 border-blue-500/40 text-blue-400"
              : "bg-[#141720] border-white/[0.07] text-slate-400 hover:text-slate-200"
          }`}
        >
          <div className="text-[11px] font-medium">Total Employers</div>
          <div className="text-xl font-bold font-mono text-slate-100 mt-1">
            {data.summary.totalCompanies}
          </div>
        </button>

        <button
          onClick={() => setActiveTier("HIGH_QUALITY")}
          className={`p-3.5 rounded-lg border text-left transition-all ${
            activeTier === "HIGH_QUALITY"
              ? "bg-emerald-600/10 border-emerald-500/40 text-emerald-400"
              : "bg-[#141720] border-white/[0.07] text-slate-400 hover:text-slate-200"
          }`}
        >
          <div className="text-[11px] font-medium flex items-center justify-between">
            <span>High Quality</span>
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
          </div>
          <div className="text-xl font-bold font-mono text-emerald-400 mt-1">
            {data.summary.highQualityCount}
          </div>
        </button>

        <button
          onClick={() => setActiveTier("AGENCY_SUSPECTED")}
          className={`p-3.5 rounded-lg border text-left transition-all ${
            activeTier === "AGENCY_SUSPECTED"
              ? "bg-amber-600/10 border-amber-500/40 text-amber-400"
              : "bg-[#141720] border-white/[0.07] text-slate-400 hover:text-slate-200"
          }`}
        >
          <div className="text-[11px] font-medium flex items-center justify-between">
            <span>Agency Suspected</span>
            <AlertTriangle className="w-3.5 h-3.5 text-amber-400" />
          </div>
          <div className="text-xl font-bold font-mono text-amber-400 mt-1">
            {data.summary.agencySuspectedCount}
          </div>
        </button>

        <button
          onClick={() => setActiveTier("SPAM_SUSPECTED")}
          className={`p-3.5 rounded-lg border text-left transition-all ${
            activeTier === "SPAM_SUSPECTED"
              ? "bg-rose-600/10 border-rose-500/40 text-rose-400"
              : "bg-[#141720] border-white/[0.07] text-slate-400 hover:text-slate-200"
          }`}
        >
          <div className="text-[11px] font-medium flex items-center justify-between">
            <span>Spam Suspected</span>
            <ShieldAlert className="w-3.5 h-3.5 text-rose-400" />
          </div>
          <div className="text-xl font-bold font-mono text-rose-400 mt-1">
            {data.summary.spamSuspectedCount}
          </div>
        </button>

        <button
          onClick={() => setActiveTier("LOW_MATCH")}
          className={`p-3.5 rounded-lg border text-left transition-all ${
            activeTier === "LOW_MATCH"
              ? "bg-purple-600/10 border-purple-500/40 text-purple-400"
              : "bg-[#141720] border-white/[0.07] text-slate-400 hover:text-slate-200"
          }`}
        >
          <div className="text-[11px] font-medium">Stack Mismatch</div>
          <div className="text-xl font-bold font-mono text-purple-400 mt-1">
            {data.summary.lowMatchCount}
          </div>
        </button>

        <button
          onClick={() => setActiveTier("BLACKLISTED")}
          className={`p-3.5 rounded-lg border text-left transition-all ${
            activeTier === "BLACKLISTED"
              ? "bg-red-600/10 border-red-500/40 text-red-400"
              : "bg-[#141720] border-white/[0.07] text-slate-400 hover:text-slate-200"
          }`}
        >
          <div className="text-[11px] font-medium flex items-center justify-between">
            <span>Blacklisted</span>
            <Ban className="w-3.5 h-3.5 text-red-400" />
          </div>
          <div className="text-xl font-bold font-mono text-red-400 mt-1">
            {data.summary.blacklistedCount}
          </div>
        </button>
      </div>

      {/* Interactive Table Container */}
      <div className="p-5 sm:p-6 rounded-xl bg-[#141720] border border-white/[0.07] shadow-xl">
        {/* Controls Bar */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-5">
          <div className="flex items-center gap-2">
            <Building2 className="w-4 h-4 text-blue-400" />
            <h2 className="text-base font-semibold text-slate-100">
              Company Intelligence & Spam Audit
            </h2>
            <span className="text-xs text-slate-400 font-mono">
              ({filteredCompanies.length} showing)
            </span>
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Search companies..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full bg-[#0d0f16] border border-white/[0.08] rounded-lg pl-8 pr-3 py-1.5 text-xs text-slate-200 placeholder-slate-500 outline-none focus:border-blue-500/50"
            />
          </div>
        </div>

        {/* Company Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs font-sans">
            <thead>
              <tr className="border-b border-white/[0.08] text-slate-400 font-mono text-[11px] pb-2">
                <th className="pb-3 font-semibold">Company</th>
                <th className="pb-3 font-semibold text-right">Total Ingested</th>
                <th className="pb-3 font-semibold text-right">Qualified</th>
                <th className="pb-3 font-semibold text-right">Rejections</th>
                <th className="pb-3 font-semibold">Primary Rejection Factors</th>
                <th className="pb-3 font-semibold text-right">Avg Score</th>
                <th className="pb-3 font-semibold text-center">Intelligence Tier</th>
                <th className="pb-3 font-semibold text-center">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.04]">
              {filteredCompanies.slice(0, 50).map((company) => {
                const isBlacklisting = blacklistingCompany === company.companyName;

                return (
                  <tr
                    key={company.normalizedCompany}
                    className="hover:bg-white/[0.02] transition-colors"
                  >
                    <td className="py-3 pr-3">
                      <div className="font-semibold text-slate-200">
                        {company.companyName}
                      </div>
                      <div className="text-[10px] text-slate-500 font-mono">
                        {company.normalizedCompany}
                      </div>
                    </td>

                    <td className="py-3 px-3 text-right font-mono text-slate-300">
                      {company.totalJobs}
                    </td>

                    <td className="py-3 px-3 text-right font-mono text-emerald-400 font-medium">
                      {company.qualifiedJobs}
                    </td>

                    <td className="py-3 px-3 text-right font-mono text-amber-400">
                      {company.candidateRejections}
                    </td>

                    <td className="py-3 px-3 text-slate-400 text-[11px]">
                      <div className="flex items-center gap-2 font-mono">
                        {company.rejectionBreakdown.agencyCount > 0 && (
                          <span className="text-amber-400">
                            {company.rejectionBreakdown.agencyCount} agency
                          </span>
                        )}
                        {company.rejectionBreakdown.techMismatchCount > 0 && (
                          <span className="text-purple-400">
                            {company.rejectionBreakdown.techMismatchCount} stack
                          </span>
                        )}
                        {company.rejectionBreakdown.poorJdCount > 0 && (
                          <span className="text-rose-400">
                            {company.rejectionBreakdown.poorJdCount} poor JD
                          </span>
                        )}
                        {company.candidateRejections === 0 && (
                          <span className="text-slate-500">None</span>
                        )}
                      </div>
                    </td>

                    <td className="py-3 px-3 text-right font-mono text-blue-400">
                      {company.avgScore}%
                    </td>

                    <td className="py-3 px-3 text-center">
                      <span
                        className={`inline-block px-2.5 py-0.5 rounded text-[11px] font-medium border ${company.classification.badgeColor}`}
                        title={company.classification.recommendation}
                      >
                        {company.classification.label}
                      </span>
                    </td>

                    <td className="py-3 pl-3 text-center">
                      {company.isBlacklisted ? (
                        <span className="inline-flex items-center gap-1 text-[11px] font-mono text-red-400/80">
                          <Ban className="w-3 h-3" />
                          Blacklisted
                        </span>
                      ) : (
                        <button
                          onClick={() => handleBlacklist(company.companyName)}
                          disabled={isBlacklisting}
                          className="px-2.5 py-1 rounded bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 border border-rose-500/20 text-[11px] font-medium transition-all hover:border-rose-500/40 disabled:opacity-50"
                        >
                          {isBlacklisting ? "Blacklisting..." : "Blacklist"}
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {filteredCompanies.length === 0 && (
          <div className="py-12 text-center text-slate-500 font-mono text-xs">
            No companies matching the selected filter.
          </div>
        )}
      </div>
    </div>
  );
}
