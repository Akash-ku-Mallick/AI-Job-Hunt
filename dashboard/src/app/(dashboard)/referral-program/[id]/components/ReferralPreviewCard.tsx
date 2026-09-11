"use client";

import { useState } from "react";
import { User, Building2, ExternalLink, Mail, Send, Copy, Check, ShieldAlert, Sparkles, FileCode } from "lucide-react";
import { ReferralRecord } from "@/lib/store/api/referralApi";
import toast from "react-hot-toast";

interface ReferralPreviewCardProps {
  referral: ReferralRecord;
  onOpenOutreachModal: () => void;
}

export default function ReferralPreviewCard({ referral, onOpenOutreachModal }: ReferralPreviewCardProps) {
  const [copied, setCopied] = useState(false);

  const profile = referral.refereeProfile || {
    name: "LinkedIn Contact",
    headline: "Engineering Professional",
    company: referral.company,
    scrapedEmail: "",
    recentPostsSummary: "Active team member."
  };

  const flow = referral.referralFlow || {
    flowType: "referee_portal_submission",
    explanation: `${referral.company} allows direct internal employee referral submissions through their HR portal.`,
    candidateShareLink: ""
  };

  const handleCopyMessage = () => {
    navigator.clipboard.writeText(referral.currentPitch);
    setCopied(true);
    toast.success("Referral message copied!");
    setTimeout(() => setCopied(false), 2000);
  };

  const handleCopyLink = () => {
    const link = flow.candidateShareLink || referral.jdUrl || "https://careers.company.com";
    navigator.clipboard.writeText(link);
    toast.success("Candidate share link copied!");
  };

  const refereeUrl = referral.refereeUrls?.[0] || `https://www.linkedin.com/search/results/all/?keywords=${encodeURIComponent(profile.name + ' ' + referral.company)}`;

  return (
    <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-6 shadow-2xl space-y-6 flex flex-col h-[650px] justify-between">
      <div className="space-y-5 overflow-y-auto pr-1">
        {/* Referee Card Header */}
        <div className="bg-slate-950 p-4 rounded-xl border border-slate-800 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-mono uppercase font-bold text-teal-400 tracking-wider">
              Scraped Referee Profile
            </span>
            {profile.scrapedEmail && (
              <span className="text-[11px] font-mono text-cyan-400 bg-cyan-950/60 border border-cyan-800/80 px-2 py-0.5 rounded">
                {profile.scrapedEmail}
              </span>
            )}
          </div>
          <div className="flex items-start justify-between gap-2">
            <div>
              <h3 className="text-base font-bold text-white flex items-center gap-1.5">
                <User className="w-4 h-4 text-teal-400" />
                <span>{profile.name}</span>
              </h3>
              <p className="text-xs text-slate-400 mt-0.5 line-clamp-1">{profile.headline}</p>
            </div>
            <a
              href={refereeUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="p-2 bg-slate-900 border border-slate-800 hover:border-teal-500/50 rounded-lg text-slate-300 hover:text-white transition-colors flex items-center gap-1 text-xs font-semibold"
            >
              <span>LinkedIn</span>
              <ExternalLink className="w-3.5 h-3.5 text-teal-400" />
            </a>
          </div>
        </div>

        {/* Organization Referral Flow Policy Badge */}
        <div className={`p-4 rounded-xl border space-y-1.5 ${
          flow.flowType === "candidate_apply_required"
            ? "bg-amber-950/30 border-amber-800/80 text-amber-300"
            : "bg-emerald-950/30 border-emerald-800/80 text-emerald-300"
        }`}>
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold font-mono uppercase tracking-wider flex items-center gap-1.5">
              <ShieldAlert className="w-4 h-4" />
              <span>Org Policy: {flow.flowType === "candidate_apply_required" ? "Candidate Application Link Required" : "Referee Internal Portal Submission"}</span>
            </span>
          </div>
          <p className="text-xs leading-relaxed opacity-90">{flow.explanation}</p>
          {flow.candidateShareLink && (
            <div className="pt-1 flex items-center gap-2">
              <span className="text-[11px] font-mono opacity-80 truncate">{flow.candidateShareLink}</span>
              <button
                onClick={handleCopyLink}
                className="text-[10px] font-bold underline cursor-pointer"
              >
                Copy Link
              </button>
            </div>
          )}
        </div>

        {/* Referral Message Card Preview */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <label className="text-xs font-bold text-slate-300 uppercase tracking-wider flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-teal-400" />
              <span>Generated Referral Pitch Message</span>
            </label>
            <button
              onClick={handleCopyMessage}
              className="text-xs text-teal-400 hover:text-teal-300 font-semibold flex items-center gap-1 cursor-pointer"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copied ? "Copied" : "Copy Pitch"}</span>
            </button>
          </div>
          <div className="bg-slate-950 border border-slate-800 rounded-xl p-4 text-xs font-mono text-slate-200 leading-relaxed whitespace-pre-wrap selection:bg-teal-500 selection:text-white">
            {referral.currentPitch}
          </div>
        </div>
      </div>

      {/* Bottom CTAs Container */}
      <div className="pt-4 border-t border-slate-800 space-y-2">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
          {/* CTA 1: Direct Referral / Copy Link */}
          <button
            onClick={handleCopyLink}
            className="py-2.5 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 hover:text-white text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Copy className="w-3.5 h-3.5 text-teal-400" />
            <span>Copy Application Link</span>
          </button>

          {/* CTA 2: Manual Redirect Option */}
          <a
            href={refereeUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="py-2.5 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 hover:text-white text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <ExternalLink className="w-3.5 h-3.5 text-cyan-400" />
            <span>Manual LinkedIn DM</span>
          </a>

          {/* CTA 3: Email Outreach Option */}
          <button
            onClick={onOpenOutreachModal}
            className="py-2.5 px-3 rounded-xl bg-gradient-to-r from-teal-600 to-emerald-600 text-white text-xs font-bold shadow-lg shadow-teal-600/30 hover:brightness-110 transition-all flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Mail className="w-3.5 h-3.5" />
            <span>Email Outreach</span>
          </button>
        </div>
      </div>
    </div>
  );
}
