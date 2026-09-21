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
    <div className="space-y-8">
      {/* Job Details Card */}
      <div className="bg-slate-900/40 backdrop-blur-md border border-slate-800/85 rounded-2xl p-6 space-y-4">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2">
            <span className="text-[10px] font-bold font-mono px-2 py-0.5 rounded bg-amber-500/10 border border-amber-500/20 text-amber-400 uppercase">
              Parsed JD
            </span>
            <span className={`text-[10px] font-bold font-mono px-2.5 py-0.5 rounded-full border ${
              job.Status === "Outreach Sent" || job.Status?.includes("Outreach Sent")
                ? "bg-emerald-950/80 text-emerald-400 border-emerald-800/80"
                : "bg-slate-950/80 text-slate-400 border-slate-800/80"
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
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-600 hover:to-amber-700 text-slate-950 font-bold text-xs shadow-md shadow-amber-500/20 transition-all hover:scale-[1.02] active:scale-95 cursor-pointer"
                title="Open original job posting in a new tab"
              >
                <ExternalLink size={13} />
                Open JD
              </a>
            ) : (
              <button
                onClick={() => setEditingUrl(true)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-slate-950 hover:bg-slate-800 border border-slate-800 text-slate-400 hover:text-amber-300 text-xs font-semibold transition-all cursor-pointer"
                title="Attach original JD URL"
              >
                <ExternalLink size={12} />
                + URL
              </button>
            )}

            {onDiscard && (
              <button
                onClick={onDiscard}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-950 hover:bg-rose-950/80 text-slate-400 hover:text-rose-300 border border-slate-800 text-xs font-semibold transition-all cursor-pointer shadow-sm"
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
          <div className="bg-slate-950 p-3.5 rounded-xl border border-slate-800 space-y-2 animate-in fade-in">
            <label className="text-xs font-semibold text-slate-300 flex items-center justify-between">
              <span>Original Job Posting URL</span>
              <span className="text-[10px] text-slate-500">e.g. LinkedIn, Indeed, Greenhouse, Lever link</span>
            </label>
            <div className="flex gap-2">
              <input
                type="url"
                placeholder="https://www.linkedin.com/jobs/view/..."
                value={customUrl}
                onChange={(e) => setCustomUrl(e.target.value)}
                className="flex-1 bg-slate-900 border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-amber-500"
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
                className="px-3 py-1.5 bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-xs rounded-lg cursor-pointer transition-colors"
              >
                Save
              </button>
              <button
                type="button"
                onClick={() => setEditingUrl(false)}
                className="px-2 py-1.5 text-slate-400 hover:text-white text-xs cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
        )}
        
        <div>
          <h2 className="text-xl font-bold text-white tracking-tight">{job.Title}</h2>
          <div className="flex items-center gap-1.5 mt-1 text-slate-300 text-sm">
            <Building2 size={14} className="text-slate-500" />
            <span className="font-semibold">{job.Company}</span>
          </div>
          <div className="flex items-center gap-1.5 mt-1 text-slate-400 text-xs">
            <MapPin size={12} className="text-slate-500" />
            <span>{job.Location}</span>
          </div>
        </div>

        <div className="border-t border-slate-800/60 pt-4 space-y-3 text-xs">
          {job.ContactEmail && (
            <div className="flex items-center justify-between bg-slate-950/50 p-2.5 rounded-xl border border-slate-800/60">
              <span className="text-slate-500">Contact Email:</span>
              <span className="font-mono text-slate-300 font-bold flex items-center gap-1">
                <Mail size={12} className="text-amber-500/70" />
                {job.ContactEmail}
              </span>
            </div>
          )}
          {job.ContactPhone && (
            <div className="flex items-center justify-between bg-slate-950/50 p-2.5 rounded-xl border border-slate-800/60">
              <span className="text-slate-500">Contact Phone / WhatsApp:</span>
              <span className="font-mono text-emerald-400 font-bold flex items-center gap-1">
                <Phone size={12} className="text-emerald-500/70" />
                {job.ContactPhone}
              </span>
            </div>
          )}
          {cleanUrl && (
            <div className="flex items-center justify-between bg-slate-950/50 p-2.5 rounded-xl border border-slate-800/60">
              <span className="text-slate-500 flex items-center gap-1">
                <ExternalLink size={12} className="text-amber-500/70" />
                Original Posting:
              </span>
              <div className="flex items-center gap-2">
                <a
                  href={cleanUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="text-amber-400 hover:text-amber-300 font-semibold flex items-center gap-1 hover:underline truncate max-w-[200px]"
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
      <div className="bg-slate-900/40 backdrop-blur-md border border-slate-800/85 rounded-2xl p-6 space-y-6">
        <div className="flex items-center justify-between">
          <h3 className="text-lg font-bold text-white flex items-center gap-1.5">
            <Layers className="text-amber-400" size={18} />
            CV Match Rating
          </h3>
          {cvEvaluated ? (
            <span className="text-[10px] font-mono text-emerald-400 flex items-center gap-1">
              <CheckCircle2 size={10} /> Evaluated with CV
            </span>
          ) : (
            <span className="text-[10px] font-mono text-amber-400/90 flex items-center gap-1.5 bg-amber-500/10 px-2 py-0.5 rounded border border-amber-500/20 animate-pulse">
              <Sparkles size={10} className="animate-spin" /> Enriching with AI...
            </span>
          )}
        </div>

        {!cvEvaluated ? (
          <div className="space-y-4">
            <div className="flex items-center gap-6">
              <div className="relative w-20 h-20 flex items-center justify-center">
                <div className="absolute inset-0 rounded-full border-4 border-slate-800/80 border-t-amber-500 animate-spin"></div>
                <span className="text-[10px] font-mono text-amber-400 font-bold z-10 select-none">AI FIT</span>
              </div>
              <div className="flex-1 space-y-2.5 animate-pulse">
                <div className="h-3 bg-slate-800/60 rounded w-1/3"></div>
                <div className="h-6 bg-slate-800/80 rounded w-1/2"></div>
                <div className="w-full bg-slate-950 h-2 rounded-full overflow-hidden border border-slate-800">
                  <div className="bg-amber-500/40 h-full w-2/3 animate-pulse"></div>
                </div>
              </div>
            </div>
            <div className="bg-slate-950/60 p-4 rounded-xl border border-slate-800/80 space-y-2 animate-pulse">
              <div className="h-3 bg-slate-800/70 rounded w-1/4"></div>
              <div className="h-3 bg-slate-800/40 rounded w-full"></div>
              <div className="h-3 bg-slate-800/40 rounded w-4/5"></div>
              <span className="text-[10px] font-mono text-slate-500 flex items-center gap-1.5 pt-1">
                <Sparkles size={11} className="text-amber-400 animate-spin" /> Evaluating candidate CV against job requirements...
              </span>
            </div>
          </div>
        ) : (
          <>
            <div className="flex items-center gap-6">
              <div className="relative flex items-center justify-center w-24 h-24">
                <svg className="w-full h-full transform -rotate-90" viewBox="0 0 36 36">
                  <path
                    className="text-slate-800"
                    strokeWidth="2.5"
                    stroke="currentColor"
                    fill="transparent"
                    d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                  />
                  <path
                    className="text-amber-500"
                    strokeDasharray={`${score}, 100`}
                    strokeWidth="2.5"
                    strokeLinecap="round"
                    stroke="currentColor"
                    fill="transparent"
                    d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                  />
                </svg>
                <div className="absolute flex flex-col items-center justify-center">
                  <span className="text-2xl font-black text-white">{score}%</span>
                  <span className="text-[8px] font-mono text-slate-500 tracking-wider">MATCH</span>
                </div>
              </div>

              <div className="flex-1 space-y-1">
                <div className="text-xs text-slate-400">Acceptance Chance:</div>
                <div className="text-lg font-extrabold text-white">{acceptanceChance}%</div>
                <div className="w-full bg-slate-950 h-1.5 rounded-full overflow-hidden border border-slate-800/80">
                  <div 
                    className="bg-gradient-to-r from-amber-500 to-emerald-500 h-full rounded-full" 
                    style={{ width: `${acceptanceChance}%` }}
                  ></div>
                </div>
              </div>
            </div>

            {reasoning && (
              <div className="bg-slate-950/60 p-4 rounded-xl border border-slate-800/80 text-xs text-slate-300 leading-relaxed">
                <strong className="text-amber-400 block mb-1">AI Reasoning:</strong>
                {reasoning}
              </div>
            )}

            {prepTopics && prepTopics.length > 0 && (
              <div className="space-y-2">
                <span className="text-xs font-semibold text-slate-400 block">Interview Topics to Prep:</span>
                <div className="flex flex-wrap gap-1.5">
                  {prepTopics.map((topic, i) => (
                    <span key={i} className="text-[10px] font-mono px-2 py-0.5 rounded-md bg-slate-950 border border-slate-800 text-slate-300">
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
        <div className="bg-slate-900/40 border border-slate-800/80 rounded-2xl p-5 space-y-3 animate-pulse">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Sparkles size={15} className="text-amber-400 animate-spin" />
              <span className="text-xs font-bold text-white">AI Company Intelligence</span>
            </div>
            <span className="text-[10px] font-mono text-slate-500">Searching web...</span>
          </div>
          <div className="h-3 bg-slate-800/60 rounded w-3/4"></div>
          <div className="h-3 bg-slate-800/40 rounded w-1/2"></div>
        </div>
      ) : (companyResearch || companyDetail) ? (
        <div className="bg-gradient-to-br from-amber-950/30 via-slate-900/60 to-slate-950 border border-amber-500/30 rounded-2xl p-5 space-y-4 shadow-xl">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <div className="p-1.5 rounded-lg bg-amber-500/10 border border-amber-500/20 text-amber-400">
                <Sparkles size={16} />
              </div>
              <h4 className="text-sm font-bold text-white tracking-wide">
                AI Company Research & Source Verification
              </h4>
            </div>
            
            <div className="flex items-center gap-2">
              <span className="text-[10px] font-mono font-bold px-2.5 py-1 rounded-full bg-amber-500/10 border border-amber-500/30 text-amber-300 flex items-center gap-1">
                <ShieldCheck size={12} className="text-amber-400" />
                {companyResearch?.sourceType || companyResearch?.source_type || "Scraped Job Description"}
              </span>
            </div>
          </div>

          {/* Firmographics & GCC Qualification Intelligence Panel */}
          {(() => {
            const gccProf = result.gcc_profile || companyResearch?.gcc_profile || companyResearch?.gccProfile || job.gcc_profile;
            if (!gccProf) return null;

            const isTargetGcc = gccProf.gcc_qualification?.is_target_gcc_50_100;
            const badgeText = gccProf.gcc_qualification?.badge || (gccProf.is_foreign_subsidiary_or_gcc ? "🌐 Foreign Subsidiary / GCC" : "🏢 Corporate Entity");
            const rationale = gccProf.gcc_qualification?.rationale;

            return (
              <div className="bg-slate-950/80 p-3.5 rounded-xl border border-slate-800 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className={`text-[11px] font-bold px-2.5 py-1 rounded-lg border flex items-center gap-1.5 ${
                      isTargetGcc 
                        ? "bg-emerald-950/80 text-emerald-300 border-emerald-500/50 shadow-sm shadow-emerald-950/50" 
                        : "bg-slate-900 text-slate-300 border-slate-700"
                    }`}>
                      <Target size={13} className={isTargetGcc ? "text-emerald-400" : "text-slate-400"} />
                      {badgeText}
                    </span>
                    {isTargetGcc && (
                      <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-md bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 animate-pulse">
                        HIGH MATCH (50–100 INDIA)
                      </span>
                    )}
                  </div>
                  <div className="text-[10px] font-mono text-slate-400 font-semibold uppercase">
                    B2B & Registry Signals
                  </div>
                </div>

                {/* 4-Column Metric Grid */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
                  <div className="bg-slate-900/80 p-2.5 rounded-lg border border-slate-800/80">
                    <div className="flex items-center gap-1 text-[10px] font-mono text-slate-400 mb-1">
                      <Globe size={11} className="text-sky-400" />
                      <span>Parent HQ</span>
                    </div>
                    <div className="text-xs font-bold text-slate-200 truncate">
                      {gccProf.parent_hq_country || "Unknown"}
                    </div>
                  </div>

                  <div className="bg-slate-900/80 p-2.5 rounded-lg border border-slate-800/80">
                    <div className="flex items-center gap-1 text-[10px] font-mono text-slate-400 mb-1">
                      <DollarSign size={11} className="text-emerald-400" />
                      <span>Investor / Funding</span>
                    </div>
                    <div className="text-xs font-bold text-slate-200 truncate" title={gccProf.investor_origin || "Unknown"}>
                      {gccProf.investor_origin || "Unknown"}
                    </div>
                  </div>

                  <div className="bg-slate-900/80 p-2.5 rounded-lg border border-slate-800/80">
                    <div className="flex items-center gap-1 text-[10px] font-mono text-slate-400 mb-1">
                      <Users size={11} className="text-amber-400" />
                      <span>Global Headcount</span>
                    </div>
                    <div className="text-xs font-bold text-slate-200 truncate">
                      {gccProf.global_headcount || "Unknown"}
                    </div>
                  </div>

                  <div className="bg-slate-900/80 p-2.5 rounded-lg border border-slate-800/80">
                    <div className="flex items-center gap-1 text-[10px] font-mono text-slate-400 mb-1">
                      <Building2 size={11} className="text-purple-400" />
                      <span>India Headcount</span>
                    </div>
                    <div className={`text-xs font-bold truncate ${isTargetGcc ? "text-emerald-300 font-extrabold" : "text-slate-200"}`}>
                      {gccProf.india_headcount_est || "Unknown"}
                    </div>
                  </div>
                </div>

                {rationale && (
                  <p className="text-[11px] text-slate-400 italic pt-0.5 leading-relaxed">
                    💡 <strong className="text-slate-300 font-medium not-italic">Signals Rationale: </strong>
                    {rationale}
                  </p>
                )}
              </div>
            );
          })()}

          <div className="bg-slate-950/70 p-3.5 rounded-xl border border-slate-800/80 space-y-1.5">
            <div className="text-[10px] font-bold font-mono text-slate-500 uppercase tracking-wider">
              Synthesized Outreach Detail
            </div>
            <p className="text-xs text-amber-200 font-medium leading-relaxed italic">
              "{companyResearch?.companyDetail || companyResearch?.company_detail || companyDetail}"
            </p>
          </div>


          {(companyResearch?.researchSummary || companyResearch?.research_summary) && (
            <p className="text-xs text-slate-300 leading-normal">
              <strong className="text-slate-200 font-semibold">Research Summary: </strong>
              {companyResearch?.researchSummary || companyResearch?.research_summary}
            </p>
          )}

          {/* Primary Source Webpage Link Button */}
          {(companyResearch?.source_url || companyResearch?.sourceUrl || (job.ReferenceURL && job.ReferenceURL.startsWith("http"))) && (
            <div className="flex items-center justify-between bg-amber-950/40 p-2.5 rounded-xl border border-amber-500/20 text-xs">
              <span className="text-slate-400 font-medium">Source Webpage Reference:</span>
              <a
                href={companyResearch?.source_url || companyResearch?.sourceUrl || job.ReferenceURL}
                target="_blank"
                rel="noreferrer"
                className="bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border border-amber-500/40 font-bold px-3 py-1 rounded-lg flex items-center gap-1.5 transition-all hover:underline"
              >
                Visit Source Page <ExternalLink size={13} />
              </a>
            </div>
          )}

          {(companyResearch?.snippetsUsed || companyResearch?.snippets_used || companyResearch?.source_links || companyResearch?.sourceLinks) && (
            <div className="pt-1 border-t border-slate-800/60">
              <button
                type="button"
                onClick={() => setShowSnippets(!showSnippets)}
                className="flex items-center justify-between w-full text-xs font-semibold text-amber-400 hover:text-amber-300 transition-colors py-1"
              >
                <span className="flex items-center gap-1.5">
                  <Search size={13} className="text-amber-400" />
                  View Source Excerpts & Verification Evidence ({
                    (companyResearch?.snippetsUsed || companyResearch?.snippets_used || []).length
                  })
                </span>
                {showSnippets ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
              </button>

              {showSnippets && (
                <div className="mt-2 space-y-2 max-h-56 overflow-y-auto pr-1">
                  {((companyResearch?.source_links && companyResearch.source_links.length > 0) ||
                    (companyResearch?.sourceLinks && companyResearch.sourceLinks.length > 0)) && (
                    <div className="space-y-1.5 mb-3">
                      <div className="text-[10px] font-bold font-mono text-slate-500 uppercase">Verified Web Source Webpages:</div>
                      {(companyResearch?.source_links || companyResearch?.sourceLinks || []).map((link, lIdx) => (
                        <a
                          key={lIdx}
                          href={link.url}
                          target="_blank"
                          rel="noreferrer"
                          className="flex items-center justify-between p-2 rounded-lg bg-slate-950 border border-slate-800 text-[11px] text-amber-400 hover:text-amber-300 hover:border-amber-500/40 transition-all group"
                        >
                          <span className="truncate max-w-[80%] font-semibold">{link.title}</span>
                          <span className="flex items-center gap-1 text-[10px] font-mono text-slate-400 group-hover:text-amber-300">
                            Visit Page <ExternalLink size={11} />
                          </span>
                        </a>
                      ))}
                    </div>
                  )}

                  {(companyResearch?.snippetsUsed || companyResearch?.snippets_used || []).map((snippet, idx) => (
                    <div key={idx} className="bg-slate-950/90 p-2.5 rounded-lg border border-slate-800/90 text-[11px] font-mono text-slate-300 leading-relaxed whitespace-pre-wrap">
                      <span className="text-amber-400 font-bold mr-1">[{idx + 1}]</span>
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
