"use client";

import React, { useState } from "react";
import { toast } from "react-hot-toast";
import { 
  Building2, 
  MapPin, 
  Mail, 
  Phone, 
  ExternalLink, 
  Layers, 
  CheckCircle2, 
  Sparkles, 
  ShieldCheck, 
  Search, 
  ChevronUp, 
  ChevronDown,
  Globe,
  Users,
  DollarSign,
  Target,
  Trash2
} from "lucide-react";
import { ParseResponse } from "../types";
import { useAppDispatch, useAppSelector } from "@/lib/store/hooks";
import { setInitialJdUrl } from "@/lib/store/slices/jdAutomationSlice";


interface JdParsedResultProps {
  result: ParseResponse;
  onDiscard?: () => void;
}

export default function JdParsedResult({ result, onDiscard }: JdParsedResultProps) {
  const dispatch = useAppDispatch();
  const reduxInitialUrl = useAppSelector((state) => state.jdAutomation.initialJdUrl);
  const [showSnippets, setShowSnippets] = useState(false);
  const [editingUrl, setEditingUrl] = useState(false);
  const [customUrl, setCustomUrl] = useState("");

  if (!result || !result.job) return null;

  const { job } = result;
  const cvEvaluated = Boolean(result.cvEvaluated || job?.cvEvaluated);
  const score = (result.score && result.score > 0) ? result.score : (job?.Score ?? 0);
  const reasoning = result.reasoning || job?.reasoning || "";
  const acceptanceChance = (result.acceptanceChance && result.acceptanceChance > 0) ? result.acceptanceChance : (job?.acceptanceChance ?? 0);
  const prepTopics = (result.prepTopics && result.prepTopics.length > 0) ? result.prepTopics : (job?.prepTopics ?? []);
  const companyResearch = result.companyResearch || job?.companyResearch;
  const companyDetail = result.companyDetail || job?.companyDetail;

  const rawUrl = 
    customUrl ||
    job?.ReferenceURL || 
    (job as any)?.url || 
    (job as any)?.ReferenceUrl || 
    result.companyResearch?.source_url || 
    result.companyResearch?.sourceUrl ||
    (result.companyResearch?.source_links && result.companyResearch.source_links[0]?.url) ||
    (result.companyResearch?.sourceLinks && result.companyResearch.sourceLinks[0]?.url) ||
    reduxInitialUrl;

  const cleanUrl = rawUrl && typeof rawUrl === "string" && (rawUrl.startsWith("http") || rawUrl.includes(".")) && !rawUrl.includes("undefined")
    ? (rawUrl.startsWith("http") ? rawUrl : `https://${rawUrl}`)
    : null;

  return (
    <div className="space-y-4">
      {/* Job Details Card */}
      <div className="bg-[var(--surface)] border border-[var(--border-hairline)] rounded-xl p-5 space-y-4 shadow-sm">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2">
            <span className="text-[10px] font-mono px-2 py-0.5 rounded-md bg-white/[0.04] border border-white/[0.08] text-slate-300 uppercase">
              Parsed JD
            </span>
            <span className={`text-[10px] font-mono px-2 py-0.5 rounded-md border ${
              job.Status === "Outreach Sent" || job.Status?.includes("Outreach Sent")
                ? "bg-emerald-950/40 text-emerald-400 border-emerald-800/40"
                : "bg-white/[0.04] text-slate-400 border-white/[0.08]"
            }`}>
              {job.Status}
            </span>
          </div>

          {/* Action to Open Original JD Page or Discard Job */}
          <div className="flex items-center gap-2">
            {cleanUrl ? (
              <a
                href={cleanUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-medium text-xs transition-colors"
                title="Open original job posting in a new tab"
              >
                <ExternalLink size={13} />
                Open JD
              </a>
            ) : (
              <button
                onClick={() => setEditingUrl(true)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] text-slate-300 text-xs font-medium transition-colors"
                title="Attach original JD URL"
              >
                <ExternalLink size={12} />
                + URL
              </button>
            )}

            {onDiscard && (
              <button
                onClick={onDiscard}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/[0.04] hover:bg-rose-950/40 text-slate-400 hover:text-rose-300 border border-white/[0.08] text-xs font-medium transition-colors"
                title="Discard and soft-delete this job from pipeline"
              >
                <Trash2 size={13} />
                Discard
              </button>
            )}
          </div>
        </div>

        {/* Inline URL Input Form */}
        {editingUrl && (
          <div className="bg-black/30 p-3 rounded-lg border border-white/[0.08] space-y-2">
            <label className="text-xs font-medium text-slate-300 flex items-center justify-between">
              <span>Original job posting URL</span>
              <span className="text-[10px] font-mono text-slate-500">LinkedIn, Indeed, Greenhouse, Lever</span>
            </label>
            <div className="flex gap-2">
              <input
                type="url"
                placeholder="https://www.linkedin.com/jobs/view/..."
                value={customUrl}
                onChange={(e) => setCustomUrl(e.target.value)}
                className="flex-1 bg-black/40 border border-white/[0.08] rounded-lg px-3 py-1.5 text-xs font-mono text-white placeholder-slate-500 focus:outline-none focus:border-white/20"
              />
              <button
                type="button"
                onClick={() => {
                  if (customUrl.trim()) {
                    let formatted = customUrl.trim();
                    if (!formatted.startsWith("http://") && !formatted.startsWith("https://")) {
                      formatted = `https://${formatted}`;
                    }
                    setCustomUrl(formatted);
                    if (job) job.ReferenceURL = formatted;
                    dispatch(setInitialJdUrl(formatted));
                    setEditingUrl(false);
                    toast.success("Original JD link attached!");
                  }
                }}
                className="px-3 py-1.5 bg-blue-600 hover:bg-blue-500 text-white font-medium text-xs rounded-lg transition-colors"
              >
                Save
              </button>
              <button
                type="button"
                onClick={() => setEditingUrl(false)}
                className="px-2 py-1.5 text-slate-400 hover:text-white text-xs"
              >
                Cancel
              </button>
            </div>
          </div>
        )}
        
        <div>
          <h2 className="text-lg font-semibold text-white tracking-tight">{job.Title}</h2>
          <div className="flex items-center gap-1.5 mt-1 text-slate-300 text-sm">
            <Building2 size={14} className="text-slate-500" />
            <span className="font-medium">{job.Company}</span>
          </div>
          <div className="flex items-center gap-1.5 mt-1 text-slate-400 text-xs">
            <MapPin size={12} className="text-slate-500" />
            <span>{job.Location}</span>
          </div>
        </div>

        <div className="border-t border-white/[0.06] pt-3.5 space-y-2.5 text-xs">
          {job.ContactEmail && (
            <div className="flex items-center justify-between bg-black/20 p-2.5 rounded-lg border border-white/[0.06]">
              <span className="text-slate-400">Contact email:</span>
              <span className="font-mono text-slate-200 font-medium flex items-center gap-1">
                <Mail size={12} className="text-slate-400" />
                {job.ContactEmail}
              </span>
            </div>
          )}
          {job.ContactPhone && (
            <div className="flex items-center justify-between bg-black/20 p-2.5 rounded-lg border border-white/[0.06]">
              <span className="text-slate-400">Contact phone / WhatsApp:</span>
              <span className="font-mono text-slate-200 font-medium flex items-center gap-1">
                <Phone size={12} className="text-slate-400" />
                {job.ContactPhone}
              </span>
            </div>
          )}
          {cleanUrl && (
            <div className="flex items-center justify-between bg-black/20 p-2.5 rounded-lg border border-white/[0.06]">
              <span className="text-slate-400 flex items-center gap-1">
                <ExternalLink size={12} className="text-slate-400" />
                Original posting:
              </span>
              <div className="flex items-center gap-2">
                <a
                  href={cleanUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="text-blue-400 hover:text-blue-300 font-medium flex items-center gap-1 hover:underline truncate max-w-[200px]"
                >
                  <span className="truncate">{cleanUrl.replace(/^https?:\/\/(www\.)?/, '').split('/')[0]}</span>
                  <ExternalLink size={12} />
                </a>
                <button
                  type="button"
                  onClick={() => {
                    setCustomUrl(cleanUrl);
                    setEditingUrl(true);
                  }}
                  className="text-[10px] text-slate-500 hover:text-slate-300 underline cursor-pointer"
                  title="Change URL"
                >
                  Edit
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Match Score Card */}
      <div className="bg-[var(--surface)] border border-[var(--border-hairline)] rounded-xl p-5 space-y-4 shadow-sm">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-white flex items-center gap-1.5">
            <Layers className="text-slate-300" size={16} />
            CV match rating
          </h3>
          {cvEvaluated ? (
            <span className="text-[10px] font-mono text-emerald-400 flex items-center gap-1">
              <CheckCircle2 size={10} /> Evaluated with CV
            </span>
          ) : (
            <span className="text-[10px] font-mono text-slate-400 flex items-center gap-1.5 bg-white/[0.04] px-2 py-0.5 rounded border border-white/[0.08]">
              Enriching with AI...
            </span>
          )}
        </div>

        {!cvEvaluated ? (
          <div className="space-y-4">
            <div className="flex items-center gap-6">
              <div className="relative w-16 h-16 flex items-center justify-center">
                <div className="absolute inset-0 rounded-full border-2 border-white/10 border-t-blue-500 animate-spin"></div>
                <span className="text-[10px] font-mono text-slate-400 font-medium z-10 select-none">AI FIT</span>
              </div>
              <div className="flex-1 space-y-2">
                <div className="h-2.5 bg-white/[0.06] rounded w-1/3"></div>
                <div className="h-5 bg-white/[0.08] rounded w-1/2"></div>
                <div className="w-full bg-black/40 h-1.5 rounded-full overflow-hidden border border-white/[0.06]">
                  <div className="bg-blue-500/40 h-full w-2/3"></div>
                </div>
              </div>
            </div>
            <div className="bg-black/20 p-3 rounded-lg border border-white/[0.06] space-y-2">
              <div className="h-2.5 bg-white/[0.08] rounded w-1/4"></div>
              <div className="h-2.5 bg-white/[0.04] rounded w-full"></div>
              <div className="h-2.5 bg-white/[0.04] rounded w-4/5"></div>
              <span className="text-[10px] font-mono text-slate-500 flex items-center gap-1.5 pt-1">
                Evaluating candidate CV against job requirements...
              </span>
            </div>
          </div>
        ) : (
          <>
            <div className="flex items-center gap-6">
              <div className="relative flex items-center justify-center w-20 h-20">
                <svg className="w-full h-full transform -rotate-90" viewBox="0 0 36 36">
                  <path
                    className="text-white/[0.08]"
                    strokeWidth="2.5"
                    stroke="currentColor"
                    fill="transparent"
                    d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                  />
                  <path
                    className="text-blue-500"
                    strokeDasharray={`${score}, 100`}
                    strokeWidth="2.5"
                    strokeLinecap="round"
                    stroke="currentColor"
                    fill="transparent"
                    d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                  />
                </svg>
                <div className="absolute flex flex-col items-center justify-center">
                  <span className="text-xl font-semibold tabular-nums text-white">{score}%</span>
                  <span className="text-[8px] font-mono text-slate-500 tracking-wider">FIT</span>
                </div>
              </div>

              <div className="flex-1 space-y-1">
                <div className="text-xs text-slate-400">Acceptance chance:</div>
                <div className="text-base font-semibold tabular-nums text-white">{acceptanceChance}%</div>
                <div className="w-full bg-black/40 h-1.5 rounded-full overflow-hidden border border-white/[0.06]">
                  <div 
                    className="bg-blue-500 h-full rounded-full" 
                    style={{ width: `${acceptanceChance}%` }}
                  ></div>
                </div>
              </div>
            </div>

            {reasoning && (
              <div className="bg-black/20 p-3 rounded-lg border border-white/[0.06] text-xs text-slate-300 leading-relaxed font-sans">
                <strong className="text-slate-200 font-medium block mb-1">Evaluation reasoning:</strong>
                {reasoning}
              </div>
            )}

            {prepTopics && prepTopics.length > 0 && (
              <div className="space-y-2">
                <span className="text-xs font-medium text-slate-400 block">Interview preparation topics:</span>
                <div className="flex flex-wrap gap-1.5">
                  {prepTopics.map((topic, i) => (
                    <span key={i} className="text-[10px] font-mono px-2 py-0.5 rounded-md bg-white/[0.04] border border-white/[0.08] text-slate-300">
                      {topic}
                    </span>
                  ))}
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {/* AI Company Research & Source Verification Card */}
      {!companyResearch && !cvEvaluated ? (
        <div className="bg-[var(--surface)] border border-[var(--border-hairline)] rounded-xl p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="text-xs font-medium text-white">Company intelligence</span>
            </div>
            <span className="text-[10px] font-mono text-slate-500">Searching web...</span>
          </div>
          <div className="h-2.5 bg-white/[0.06] rounded w-3/4"></div>
          <div className="h-2.5 bg-white/[0.04] rounded w-1/2"></div>
        </div>
      ) : (companyResearch || companyDetail) ? (
        <div className="bg-[var(--surface)] border border-[var(--border-hairline)] rounded-xl p-4 space-y-3 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <div className="w-6 h-6 rounded-md bg-white/[0.04] border border-white/[0.08] text-slate-300 flex items-center justify-center">
                <Building2 size={13} />
              </div>
              <h4 className="text-xs font-semibold text-white">
                Company research & verification
              </h4>
            </div>
            
            <div className="flex items-center gap-2">
              <span className="text-[10px] font-mono px-2 py-0.5 rounded-md bg-white/[0.04] border border-white/[0.08] text-slate-300 flex items-center gap-1">
                <ShieldCheck size={11} className="text-slate-400" />
                {companyResearch?.sourceType || companyResearch?.source_type || "Scraped job description"}
              </span>
            </div>
          </div>

          {/* Firmographics & GCC Qualification Intelligence Panel */}
          {(() => {
            const gccProf = result.gcc_profile || companyResearch?.gcc_profile || companyResearch?.gccProfile || job.gcc_profile;
            if (!gccProf) return null;

            const isTargetGcc = gccProf.gcc_qualification?.is_target_gcc_50_100;
            const badgeText = gccProf.gcc_qualification?.badge || (gccProf.is_foreign_subsidiary_or_gcc ? "Foreign Subsidiary / GCC" : "Corporate Entity");
            const rationale = gccProf.gcc_qualification?.rationale;

            return (
              <div className="bg-black/20 p-3 rounded-lg border border-white/[0.06] space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] font-medium px-2 py-0.5 rounded-md border border-white/[0.08] bg-white/[0.04] text-slate-200 flex items-center gap-1.5">
                      <Target size={12} className="text-slate-400" />
                      {badgeText}
                    </span>
                    {isTargetGcc && (
                      <span className="text-[10px] font-mono px-2 py-0.5 rounded-md bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                        Target GCC (50–100 India)
                      </span>
                    )}
                  </div>
                  <div className="text-[10px] font-mono text-slate-500 uppercase">
                    Signals
                  </div>
                </div>

                {/* 4-Column Metric Grid */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
                  <div className="bg-black/30 p-2 rounded-lg border border-white/[0.06]">
                    <div className="flex items-center gap-1 text-[10px] font-mono text-slate-500 mb-0.5">
                      <Globe size={11} className="text-slate-400" />
                      <span>Parent HQ</span>
                    </div>
                    <div className="text-xs font-semibold text-slate-200 truncate">
                      {gccProf.parent_hq_country || "Unknown"}
                    </div>
                  </div>

                  <div className="bg-black/30 p-2 rounded-lg border border-white/[0.06]">
                    <div className="flex items-center gap-1 text-[10px] font-mono text-slate-500 mb-0.5">
                      <DollarSign size={11} className="text-slate-400" />
                      <span>Investor / Funding</span>
                    </div>
                    <div className="text-xs font-semibold text-slate-200 truncate" title={gccProf.investor_origin || "Unknown"}>
                      {gccProf.investor_origin || "Unknown"}
                    </div>
                  </div>

                  <div className="bg-black/30 p-2 rounded-lg border border-white/[0.06]">
                    <div className="flex items-center gap-1 text-[10px] font-mono text-slate-500 mb-0.5">
                      <Users size={11} className="text-slate-400" />
                      <span>Global Headcount</span>
                    </div>
                    <div className="text-xs font-semibold text-slate-200 truncate">
                      {gccProf.global_headcount || "Unknown"}
                    </div>
                  </div>

                  <div className="bg-black/30 p-2 rounded-lg border border-white/[0.06]">
                    <div className="flex items-center gap-1 text-[10px] font-mono text-slate-500 mb-0.5">
                      <Building2 size={11} className="text-slate-400" />
                      <span>India Headcount</span>
                    </div>
                    <div className="text-xs font-semibold text-slate-200 truncate">
                      {gccProf.india_headcount_est || "Unknown"}
                    </div>
                  </div>
                </div>

                {rationale && (
                  <p className="text-[11px] text-slate-400 pt-0.5 leading-relaxed">
                    <strong className="text-slate-300 font-medium">Signals rationale: </strong>
                    {rationale}
                  </p>
                )}
              </div>
            );
          })()}

          <div className="bg-black/20 p-3 rounded-lg border border-white/[0.06] space-y-1">
            <div className="text-[10px] font-mono text-slate-500 uppercase tracking-wider">
              Synthesized outreach detail
            </div>
            <p className="text-xs text-slate-200 leading-relaxed italic">
              "{companyResearch?.companyDetail || companyResearch?.company_detail || companyDetail}"
            </p>
          </div>

          {(companyResearch?.researchSummary || companyResearch?.research_summary) && (
            <p className="text-xs text-slate-300 leading-normal">
              <strong className="text-slate-200 font-medium">Research summary: </strong>
              {companyResearch?.researchSummary || companyResearch?.research_summary}
            </p>
          )}

          {/* Primary Source Webpage Link Button */}
          {(companyResearch?.source_url || companyResearch?.sourceUrl || (job.ReferenceURL && job.ReferenceURL.startsWith("http"))) && (
            <div className="flex items-center justify-between bg-black/20 p-2.5 rounded-lg border border-white/[0.06] text-xs">
              <span className="text-slate-400">Source reference:</span>
              <a
                href={companyResearch?.source_url || companyResearch?.sourceUrl || job.ReferenceURL}
                target="_blank"
                rel="noreferrer"
                className="bg-white/[0.04] hover:bg-white/[0.08] text-slate-200 border border-white/[0.08] font-medium px-2.5 py-1 rounded-md flex items-center gap-1.5 transition-colors"
              >
                Visit source page <ExternalLink size={12} />
              </a>
            </div>
          )}

          {(companyResearch?.snippetsUsed || companyResearch?.snippets_used || companyResearch?.source_links || companyResearch?.sourceLinks) && (
            <div className="pt-1 border-t border-white/[0.06]">
              <button
                type="button"
                onClick={() => setShowSnippets(!showSnippets)}
                className="flex items-center justify-between w-full text-xs font-medium text-slate-400 hover:text-slate-200 transition-colors py-1"
              >
                <span className="flex items-center gap-1.5">
                  <Search size={13} className="text-slate-500" />
                  Source excerpts ({
                    (companyResearch?.snippetsUsed || companyResearch?.snippets_used || []).length
                  })
                </span>
                {showSnippets ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
              </button>

              {showSnippets && (
                <div className="mt-2 space-y-2 max-h-56 overflow-y-auto pr-1">
                  {((companyResearch?.source_links && companyResearch.source_links.length > 0) ||
                    (companyResearch?.sourceLinks && companyResearch.sourceLinks.length > 0)) && (
                    <div className="space-y-1.5 mb-2.5">
                      <div className="text-[10px] font-mono text-slate-500 uppercase">Verified sources:</div>
                      {(companyResearch?.source_links || companyResearch?.sourceLinks || []).map((link, lIdx) => (
                        <a
                          key={lIdx}
                          href={link.url}
                          target="_blank"
                          rel="noreferrer"
                          className="flex items-center justify-between p-2 rounded-lg bg-black/30 border border-white/[0.06] text-[11px] text-blue-400 hover:text-blue-300 transition-colors group"
                        >
                          <span className="truncate max-w-[80%] font-medium">{link.title}</span>
                          <span className="flex items-center gap-1 text-[10px] font-mono text-slate-500 group-hover:text-slate-300">
                            Visit page <ExternalLink size={11} />
                          </span>
                        </a>
                      ))}
                    </div>
                  )}

                  {(companyResearch?.snippetsUsed || companyResearch?.snippets_used || []).map((snippet, idx) => (
                    <div key={idx} className="bg-black/30 p-2.5 rounded-lg border border-white/[0.06] text-[11px] font-mono text-slate-300 leading-relaxed whitespace-pre-wrap">
                      <span className="text-slate-500 font-medium mr-1">[{idx + 1}]</span>
                      {snippet}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      ) : null}
    </div>
  );
}
