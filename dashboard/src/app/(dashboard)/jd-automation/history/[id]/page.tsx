"use client";

import { use, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "react-hot-toast";
import {
  ArrowLeft,
  Building2,
  MapPin,
  Clock,
  Send,
  Copy,
  Check,
  ExternalLink,
  FileText,
  Mail,
  UserCheck,
  Sparkles,
  ShieldAlert,
  ChevronDown,
  ChevronUp,
  Globe,
  Share2,
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
  MessageSquare,
} from "lucide-react";

import { useGetJdHistoryByIdQuery } from "@/lib/store/api/jdAutomationApi";
import { useAppDispatch } from "@/lib/store/hooks";
import { setFollowUpJob } from "@/lib/store/slices/jdAutomationSlice";
import { useGetProfileQuery } from "@/lib/store/api/profileApi";
import { Job, ParseResponse, OutreachHistoryEntry } from "../../types";
import EmailThreadBadge from "@/components/ui/EmailThreadBadge";
import EmailThreadActionModal from "@/components/ui/EmailThreadActionModal";
import { SerializedEmailThread } from "@/app/lib/emailThreads";

export default function JdHistoryDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  const router = useRouter();
  const dispatch = useAppDispatch();
  const { data: profile } = useGetProfileQuery();
  const senderName = profile?.name || "";

  const { data, isLoading, error, refetch } = useGetJdHistoryByIdQuery(id);
  const job: Job | undefined = data?.job;

  const [copiedSection, setCopiedSection] = useState<string | null>(null);
  const [showFullJd, setShowFullJd] = useState(false);
  const [syncingThread, setSyncingThread] = useState(false);
  const [activeModal, setActiveModal] = useState<{ thread: SerializedEmailThread; mode: "reply" | "retry" } | null>(null);

  const handleSyncThreads = async () => {
    setSyncingThread(true);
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
      setSyncingThread(false);
    }
  };

  const copyToClipboard = async (text: string, sectionKey: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedSection(sectionKey);
      setTimeout(() => setCopiedSection(null), 1800);
      toast.success("Copied to clipboard");
    } catch {
      toast.error("Failed to copy");
    }
  };

  const handleLoadJobForFollowUp = (jobData: Job) => {
    const parseResp: ParseResponse = {
      success: true,
      job: jobData,
      cvEvaluated: jobData.cvEvaluated,
      score: jobData.Score,
      reasoning: jobData.reasoning,
      acceptanceChance: jobData.acceptanceChance,
      prepTopics: jobData.prepTopics,
      companyDetail: jobData.companyDetail,
      companyResearch: jobData.companyResearch,
      emailDraft: jobData.emailDraft || {
        subject: `Follow-up: Application for ${jobData.Title}${senderName ? ` - ${senderName}` : ""}`,
        body: `Hi ${jobData.Company} Recruiting Team,\n\nI wanted to follow up on my recent outreach regarding the ${jobData.Title} role at ${jobData.Company}.\n\nI remain very enthusiastic about your team's work and would welcome a brief conversation.\n\nBest regards${senderName ? `,\n${senderName}` : ""}`,
      },
      whatsappDraft: jobData.whatsappDraft || `Hi team, following up on the ${jobData.Title} role at ${jobData.Company}!`,
      extractedEmail: jobData.ContactEmail,
      extractedPhone: jobData.ContactPhone,
    };

    dispatch(setFollowUpJob(parseResp));
    toast.success(`Loaded ${jobData.Title} into Outreach Suite!`);
    router.push("/jd-automation");
  };

  if (isLoading) {
    return (
      <div className="p-6 max-w-7xl mx-auto space-y-6">
        <div className="h-6 w-32 bg-white/[0.04] rounded animate-pulse" />
        <div className="h-28 bg-[var(--surface)] border border-[var(--border-hairline)] rounded-xl animate-pulse" />
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-8 h-96 bg-[var(--surface)] border border-[var(--border-hairline)] rounded-xl animate-pulse" />
          <div className="lg:col-span-4 h-96 bg-[var(--surface)] border border-[var(--border-hairline)] rounded-xl animate-pulse" />
        </div>
      </div>
    );
  }

  if (error || !job) {
    return (
      <div className="p-12 max-w-3xl mx-auto text-center space-y-4">
        <div className="w-12 h-12 rounded-xl bg-white/[0.04] border border-white/[0.08] text-slate-400 flex items-center justify-center mx-auto">
          <FileText size={20} />
        </div>
        <h2 className="text-base font-semibold text-slate-100">Job record not found</h2>
        <p className="text-xs text-slate-400 max-w-sm mx-auto">
          The requested record could not be found or may have been deleted.
        </p>
        <Link
          href="/jd-automation/history"
          className="inline-flex items-center gap-1.5 text-xs text-blue-400 hover:text-blue-300 font-medium pt-2"
        >
          <ArrowLeft size={13} /> Return to History
        </Link>
      </div>
    );
  }

  const outreachHistory: OutreachHistoryEntry[] = job.outreach_history || [];
  const score = typeof job.Score === "number" ? job.Score : 0;
  const isSent =
    job.Status === "Outreach Sent" ||
    job.Status?.includes("Outreach Sent") ||
    Boolean(job.sent_emails && job.sent_emails.length > 0) ||
    outreachHistory.length > 0;
  const isAutoApplied =
    job.Status?.toLowerCase().includes("auto-applied") || Boolean(job.autoApplied);

  const recruiterFinder = (job as any).recruiterFinder;
  const delivery = recruiterFinder?.delivery;
  const warnings = recruiterFinder?.warnings || [];
  const emailThreads = job.emailThreads || [];
  const latestThread = job.latestEmailThread || emailThreads[0] || null;

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto space-y-6">
      {/* Breadcrumb Bar */}
      <div className="flex items-center justify-between">
        <Link
          href="/jd-automation/history"
          className="inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-slate-200 font-mono transition-colors group"
        >
          <ArrowLeft size={13} className="group-hover:-translate-x-0.5 transition-transform" />
          <span>Back to history</span>
        </Link>

        <span className="text-[11px] font-mono text-slate-500">
          ID: {job._id || job.id || "local"}
        </span>
      </div>

      {/* Primary Header Card */}
      <div className="bg-[var(--surface)] border border-[var(--border-hairline)] rounded-xl p-5 sm:p-6 flex flex-col md:flex-row md:items-center justify-between gap-5">
        <div className="space-y-2 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-mono font-medium px-2 py-0.5 rounded-md bg-white/[0.04] border border-white/[0.08] text-slate-200">
              {job.Company}
            </span>
            <span
              className={`text-[10px] font-mono font-medium px-2 py-0.5 rounded-md border ${
                isAutoApplied
                  ? "bg-emerald-500/10 text-emerald-300 border-emerald-500/20"
                  : isSent
                  ? "bg-emerald-500/10 text-emerald-400 border-emerald-500/20"
                  : job.Status === "Filtered"
                  ? "bg-blue-500/10 text-blue-300 border-blue-500/20"
                  : "bg-white/[0.04] text-slate-300 border-white/[0.08]"
              }`}
            >
              {isAutoApplied ? "Auto-applied" : isSent ? "Outreach sent" : job.Status || "Pending"}
            </span>
            {delivery?.category === "undeliverable" && (
              <span className="text-[10px] font-mono px-2 py-0.5 rounded-md border bg-rose-500/10 text-rose-300 border-rose-500/30">
                Bounce (5.1.1)
              </span>
            )}
            {delivery?.category === "policy_blocked" && (
              <span className="text-[10px] font-mono px-2 py-0.5 rounded-md border bg-amber-500/10 text-amber-300 border-amber-500/30">
                Policy Blocked (5.7.1)
              </span>
            )}
            {latestThread && <EmailThreadBadge thread={latestThread} />}
          </div>

          <h1 className="text-lg sm:text-xl font-semibold text-slate-100 tracking-tight">
            {job.Title}
          </h1>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-400 font-sans">
            <span className="flex items-center gap-1">
              <Building2 size={12} className="text-slate-500 shrink-0" />
              {job.Company}
            </span>
            <span className="flex items-center gap-1">
              <MapPin size={12} className="text-slate-500 shrink-0" />
              {job.Location || "Remote"}
            </span>
            <span className="flex items-center gap-1 font-mono text-[11px] text-slate-500">
              <Clock size={11} className="shrink-0" />
              {job.updated_at
                ? new Date(job.updated_at).toLocaleDateString(undefined, {
                    month: "short",
                    day: "numeric",
                    year: "numeric",
                  })
                : "Saved"}
            </span>
          </div>
        </div>

        {/* Quick Action Buttons */}
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={handleSyncThreads}
            disabled={syncingThread}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white/[0.03] hover:bg-white/[0.06] border border-white/[0.08] text-xs font-medium text-slate-300 hover:text-white transition-colors cursor-pointer disabled:opacity-50"
          >
            <RefreshCw size={12} className={syncingThread ? "animate-spin text-blue-400" : ""} />
            <span>{syncingThread ? "Syncing..." : "Sync Thread"}</span>
          </button>

          {latestThread && (
            <button
              type="button"
              onClick={() =>
                setActiveModal({
                  thread: latestThread,
                  mode: latestThread.status === "bounced" ? "retry" : "reply",
                })
              }
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium text-white transition-colors shadow-sm cursor-pointer ${
                latestThread.status === "bounced" || latestThread.status === "silent_failed"
                  ? "bg-amber-600 hover:bg-amber-500"
                  : "bg-emerald-600 hover:bg-emerald-500"
              }`}
            >
              <MessageSquare size={12} />
              <span>
                {latestThread.status === "bounced"
                  ? "Retry Alternate Email"
                  : latestThread.status === "silent_failed"
                  ? "Send Follow-up"
                  : "Reply in Thread"}
              </span>
            </button>
          )}

          {job.ReferenceURL && (
            <a
              href={job.ReferenceURL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white/[0.03] hover:bg-white/[0.06] border border-white/[0.08] text-xs font-medium text-slate-300 hover:text-white transition-colors"
            >
              <span>Original post</span>
              <ExternalLink size={12} className="text-slate-400" />
            </a>
          )}

          <button
            type="button"
            onClick={() => handleLoadJobForFollowUp(job)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-xs font-medium text-white transition-colors shadow-sm cursor-pointer"
          >
            <Send size={12} />
            <span>Load for follow-up</span>
          </button>
        </div>
      </div>

      {/* Main 2-Column Responsive Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Column: History Thread & Analysis (8 cols) */}
        <div className="lg:col-span-8 space-y-6">
          {/* Section: Tracked Email Threads & AI Diagnosis */}
          {emailThreads.length > 0 && (
            <div className="bg-[var(--surface)] border border-[var(--border-hairline)] rounded-xl p-5 sm:p-6 space-y-4">
              <div className="flex items-center justify-between border-b border-white/[0.06] pb-3">
                <div className="flex items-center gap-2">
                  <MessageSquare size={15} className="text-blue-400" />
                  <h2 className="text-sm font-semibold text-slate-100">Live Email Threads & AI Scoring</h2>
                </div>
                <span className="text-[11px] font-mono text-slate-400">
                  {emailThreads.length} tracked thread{emailThreads.length === 1 ? "" : "s"}
                </span>
              </div>

              <div className="space-y-4">
                {emailThreads.map((th) => {
                  const isFailed = th.status === "bounced" || th.status === "silent_failed";
                  const msgs = th.messages || [];
                  return (
                    <div key={th._id} className="bg-black/30 border border-white/[0.08] rounded-xl p-4 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.06] pb-2.5">
                        <div className="space-y-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-xs font-mono text-slate-200">{th.toEmail}</span>
                            <EmailThreadBadge thread={th} />
                          </div>
                          {th.rootMessageId && (
                            <p className="text-[10px] font-mono text-slate-500 truncate max-w-md">
                              Message-ID: {th.rootMessageId}
                            </p>
                          )}
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setActiveModal({ thread: th, mode: "reply" })}
                            className="px-2.5 py-1.5 rounded-lg bg-blue-600/20 hover:bg-blue-600/30 border border-blue-500/30 text-blue-300 text-xs font-medium cursor-pointer"
                          >
                            {isFailed ? "Follow up" : "Reply in Thread"}
                          </button>
                          {isFailed && (
                            <button
                              type="button"
                              onClick={() => setActiveModal({ thread: th, mode: "retry" })}
                              className="px-2.5 py-1.5 rounded-lg bg-amber-600/20 hover:bg-amber-600/30 border border-amber-500/30 text-amber-300 text-xs font-medium cursor-pointer"
                            >
                              Retry Alternate
                            </button>
                          )}
                        </div>
                      </div>

                      {th.aiAnalysis && (
                        <div className={`rounded-lg p-3 border text-xs space-y-1 ${isFailed ? "bg-rose-950/20 border-rose-500/20" : "bg-blue-950/20 border-blue-500/20"}`}>
                          <p className="text-slate-200 font-medium">{th.aiAnalysis.summary}</p>
                          {th.aiAnalysis.whatWorkedOrFailed && (
                            <p className="text-[11px] text-slate-400">{th.aiAnalysis.whatWorkedOrFailed}</p>
                          )}
                        </div>
                      )}

                      {msgs.length > 0 && (
                        <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                          {msgs.map((m, mIdx) => (
                            <div
                              key={mIdx}
                              className={`rounded-lg border p-2.5 text-xs ${
                                m.direction === "out"
                                  ? "bg-emerald-500/5 border-emerald-500/20 ml-3"
                                  : m.kind === "bounce"
                                  ? "bg-rose-500/10 border-rose-500/25 mr-3"
                                  : "bg-black/40 border-white/[0.08] mr-3"
                              }`}
                            >
                              <div className="flex items-center justify-between text-[10px] font-mono text-slate-400 mb-1">
                                <span className="font-semibold text-slate-200">
                                  {m.direction === "out" ? "You" : m.from || "Recipient"}
                                  {m.kind === "bounce" ? " (Bounce DSN)" : ""}
                                </span>
                                <span>{m.at ? new Date(m.at).toLocaleString() : ""}</span>
                              </div>
                              <p className="text-[11px] text-slate-300 whitespace-pre-wrap leading-relaxed">
                                {(m.bodyText || m.snippet || "").slice(0, 1000)}
                              </p>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Section: Outreach Activity Thread */}
          <div className="bg-[var(--surface)] border border-[var(--border-hairline)] rounded-xl p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-white/[0.06] pb-3">
              <div className="flex items-center gap-2">
                <Mail size={15} className="text-slate-400" />
                <h2 className="text-sm font-semibold text-slate-100">Outreach Thread History</h2>
              </div>
              <span className="text-[11px] font-mono text-slate-400 tabular-nums">
                {outreachHistory.length} message{outreachHistory.length === 1 ? "" : "s"} logged
              </span>
            </div>

            {outreachHistory.length === 0 ? (
              <div className="p-8 text-center space-y-2 border border-dashed border-white/[0.08] rounded-lg">
                <p className="text-xs text-slate-400 font-medium">No outreach sent for this job yet</p>
                <p className="text-[11px] text-slate-500 max-w-sm mx-auto">
                  Click &ldquo;Load for follow-up&rdquo; above to generate and send tailored pitches from the Outreach Suite.
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                {outreachHistory.map((entry, idx) => {
                  const channel = entry.channel || "email";
                  const copyKey = `msg-${idx}`;
                  return (
                    <div
                      key={idx}
                      className="bg-black/30 border border-white/[0.06] rounded-xl p-4 sm:p-5 space-y-3"
                    >
                      {/* Thread Header */}
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.06] pb-3">
                        <div className="flex items-center gap-2">
                          <span
                            className={`text-[10px] font-mono font-medium px-2 py-0.5 rounded-md border ${
                              channel === "whatsapp"
                                ? "bg-emerald-500/10 text-emerald-300 border-emerald-500/20"
                                : channel === "linkedin"
                                ? "bg-sky-500/10 text-sky-300 border-sky-500/20"
                                : "bg-blue-500/10 text-blue-300 border-blue-500/20"
                            }`}
                          >
                            {channel.toUpperCase()}
                          </span>
                          <span className="text-xs font-mono text-slate-300 truncate max-w-xs">
                            To: {entry.to || job.ContactEmail || "Recipient"}
                          </span>
                        </div>

                        <div className="flex items-center gap-3">
                          <span className="text-[10px] font-mono text-slate-500 tabular-nums">
                            {entry.sentAt
                              ? new Date(entry.sentAt).toLocaleString(undefined, {
                                  month: "short",
                                  day: "numeric",
                                  hour: "2-digit",
                                  minute: "2-digit",
                                })
                              : entry.date || ""}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              copyToClipboard(
                                `${entry.subject ? `Subject: ${entry.subject}\n\n` : ""}${entry.body || ""}`,
                                copyKey
                              )
                            }
                            className="p-1 rounded-md bg-white/[0.04] hover:bg-white/[0.08] text-slate-400 hover:text-slate-200 transition-colors"
                            title="Copy message body"
                          >
                            {copiedSection === copyKey ? (
                              <Check size={12} className="text-emerald-400" />
                            ) : (
                              <Copy size={12} />
                            )}
                          </button>
                        </div>
                      </div>

                      {/* Subject Line (if email) */}
                      {entry.subject && (
                        <div className="text-xs">
                          <span className="text-slate-500 font-mono text-[11px]">Subject: </span>
                          <span className="text-slate-200 font-medium">{entry.subject}</span>
                        </div>
                      )}

                      {/* Message Content */}
                      {entry.body && (
                        <div className="p-3.5 rounded-lg bg-black/40 border border-white/[0.04] text-xs font-mono text-slate-300 whitespace-pre-wrap leading-relaxed">
                          {entry.body}
                        </div>
                      )}

                      {/* Metadata Footer: Attached Resume & Delivery Status */}
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px] text-slate-500 font-mono">
                        <div className="flex items-center gap-1.5">
                          <FileText size={12} className="text-slate-500" />
                          <span>Attachment:</span>
                          <span className="text-slate-300">
                            {!entry.resume
                              ? "Not recorded"
                              : entry.resume.mode === "tailored"
                              ? `Tailored Resume (${entry.resume.filename || "PDF"})`
                              : entry.resume.mode === "none"
                              ? "None"
                              : "Original resume"}
                          </span>
                        </div>

                        {delivery && (
                          <span className="text-[10px] text-slate-400">
                            Server: {delivery.provider || "mail"} · {delivery.category}
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Section: AI Evaluation & Fit Reasoning */}
          <div className="bg-[var(--surface)] border border-[var(--border-hairline)] rounded-xl p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-white/[0.06] pb-3">
              <div className="flex items-center gap-2">
                <Sparkles size={15} className="text-slate-400" />
                <h2 className="text-sm font-semibold text-slate-100">AI Evaluation & Fit Breakdown</h2>
              </div>
              <span className="text-xs font-mono font-semibold text-slate-200 tabular-nums">
                {score > 0 ? `${score}% Match` : "Unscored"}
              </span>
            </div>

            {/* Score Visual Bar */}
            <div className="space-y-1.5">
              <div className="w-full bg-white/[0.06] h-1.5 rounded-full overflow-hidden">
                <div
                  className="bg-blue-500 h-full rounded-full transition-all duration-300"
                  style={{ width: `${Math.min(100, Math.max(0, score))}%` }}
                />
              </div>
            </div>

            {/* Reasoning Paragraph */}
            {job.reasoning ? (
              <p className="text-xs text-slate-300 leading-relaxed bg-black/30 p-3.5 rounded-lg border border-white/[0.06]">
                {job.reasoning}
              </p>
            ) : (
              <p className="text-xs text-slate-500 italic">No AI reasoning text generated for this role.</p>
            )}

            {/* Prep Topics */}
            {job.prepTopics && job.prepTopics.length > 0 && (
              <div className="space-y-2 pt-1">
                <span className="text-xs font-medium text-slate-400 block">
                  Recommended Interview Prep Topics
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {job.prepTopics.map((topic, i) => (
                    <span
                      key={i}
                      className="text-[11px] font-mono px-2.5 py-1 rounded-md bg-white/[0.03] border border-white/[0.06] text-slate-300"
                    >
                      {topic}
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Section: Raw Job Description Text */}
          {job.Description && (
            <div className="bg-[var(--surface)] border border-[var(--border-hairline)] rounded-xl p-5 sm:p-6 space-y-3">
              <div className="flex items-center justify-between border-b border-white/[0.06] pb-3">
                <span className="text-xs font-medium text-slate-300 flex items-center gap-1.5">
                  <FileText size={14} className="text-slate-400" />
                  Job Description Text
                </span>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => copyToClipboard(job.Description, "jd-text")}
                    className="p-1 rounded-md bg-white/[0.04] hover:bg-white/[0.08] text-slate-400 hover:text-slate-200 text-xs font-mono inline-flex items-center gap-1 px-2"
                  >
                    {copiedSection === "jd-text" ? <Check size={11} className="text-emerald-400" /> : <Copy size={11} />}
                    <span>{copiedSection === "jd-text" ? "Copied" : "Copy JD"}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setShowFullJd((prev) => !prev)}
                    className="p-1 rounded-md bg-white/[0.04] hover:bg-white/[0.08] text-slate-400 hover:text-slate-200 text-xs font-mono inline-flex items-center gap-1 px-2"
                  >
                    {showFullJd ? <ChevronUp size={11} /> : <ChevronDown size={11} />}
                    <span>{showFullJd ? "Collapse" : "Expand"}</span>
                  </button>
                </div>
              </div>

              <div
                className={`p-3.5 rounded-lg bg-black/40 border border-white/[0.04] text-xs font-mono text-slate-400 leading-relaxed whitespace-pre-wrap transition-all overflow-y-auto ${
                  showFullJd ? "max-h-none" : "max-h-48"
                }`}
              >
                {job.Description}
              </div>
            </div>
          )}
        </div>

        {/* Right Column: Recruiter Intel & Company Sidebar (4 cols) */}
        <div className="lg:col-span-4 space-y-6">
          {/* Target Recruiter & Delivery Card */}
          <div className="bg-[var(--surface)] border border-[var(--border-hairline)] rounded-xl p-5 space-y-3.5">
            <div className="flex items-center justify-between border-b border-white/[0.06] pb-2.5">
              <span className="text-xs font-semibold text-slate-200 flex items-center gap-1.5">
                <UserCheck size={14} className="text-slate-400" />
                Target Recruiter
              </span>
              {recruiterFinder?.emailLabel && (
                <span className="text-[10px] font-mono px-2 py-0.5 rounded-md bg-white/[0.04] border border-white/[0.08] text-slate-300">
                  {recruiterFinder.emailLabel}
                </span>
              )}
            </div>

            {recruiterFinder?.contact ? (
              <div className="space-y-2 text-xs">
                <div>
                  <p className="font-semibold text-slate-100">
                    {recruiterFinder.contact.name || "Hiring Team"}
                  </p>
                  {recruiterFinder.contact.title && (
                    <p className="text-slate-400 text-[11px] mt-0.5">
                      {recruiterFinder.contact.title}
                    </p>
                  )}
                </div>

                {recruiterFinder.contact.email && (
                  <div className="flex items-center justify-between pt-1">
                    <span className="font-mono text-slate-300 text-[11px] truncate">
                      {recruiterFinder.contact.email}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        copyToClipboard(recruiterFinder.contact.email, "recruiter-email")
                      }
                      className="p-1 rounded bg-white/[0.04] hover:bg-white/[0.08] text-slate-400"
                    >
                      {copiedSection === "recruiter-email" ? (
                        <Check size={11} className="text-emerald-400" />
                      ) : (
                        <Copy size={11} />
                      )}
                    </button>
                  </div>
                )}

                {recruiterFinder.contact.linkedinUrl && (
                  <div className="pt-1">
                    <a
                      href={recruiterFinder.contact.linkedinUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-[11px] text-sky-400 hover:text-sky-300 font-mono"
                    >
                      <span>LinkedIn Profile</span>
                      <ExternalLink size={10} />
                    </a>
                  </div>
                )}
              </div>
            ) : job.ContactEmail ? (
              <div className="space-y-1 text-xs">
                <span className="text-slate-500 font-mono text-[10px] block">Extracted Contact</span>
                <p className="font-mono text-slate-200">{job.ContactEmail}</p>
                {job.ContactPhone && (
                  <p className="font-mono text-slate-400 text-[11px]">{job.ContactPhone}</p>
                )}
              </div>
            ) : (
              <p className="text-xs text-slate-500">No specific recruiter linked to this record yet.</p>
            )}

            {/* Delivery warnings / policy notices */}
            {delivery?.category === "policy_blocked" && (
              <div className="p-3 rounded-lg bg-amber-950/30 border border-amber-800/30 space-y-1 text-xs text-amber-200">
                <div className="flex items-center gap-1 font-semibold text-[11px]">
                  <ShieldAlert size={12} className="text-amber-400" />
                  <span>Tenant Policy Block (5.7.1)</span>
                </div>
                <p className="text-[10px] text-amber-300/80 leading-relaxed">
                  This company refuses external cold emails via Exchange transport rules. Outreach via LinkedIn is recommended.
                </p>
              </div>
            )}

            {warnings.length > 0 && (
              <div className="space-y-1 pt-1">
                {warnings.map((w: string, i: number) => (
                  <p key={i} className="text-[10px] text-amber-400/90 flex items-start gap-1">
                    <AlertTriangle size={11} className="shrink-0 mt-0.5" />
                    <span>{w}</span>
                  </p>
                ))}
              </div>
            )}
          </div>

          {/* Company Research & Intel Card */}
          <div className="bg-[var(--surface)] border border-[var(--border-hairline)] rounded-xl p-5 space-y-3.5">
            <div className="flex items-center justify-between border-b border-white/[0.06] pb-2.5">
              <span className="text-xs font-semibold text-slate-200 flex items-center gap-1.5">
                <Building2 size={14} className="text-slate-400" />
                Company Overview
              </span>
              <span className="text-[10px] font-mono text-slate-500">
                {job.normalized_company || job.Company}
              </span>
            </div>

            <div className="space-y-2.5 text-xs text-slate-300">
              {job.companyDetail && (
                <p className="text-[11px] text-slate-400 leading-relaxed bg-black/20 p-2.5 rounded-lg border border-white/[0.04]">
                  {job.companyDetail}
                </p>
              )}

              {job.companyResearch?.research_summary && (
                <div className="space-y-1">
                  <span className="text-[11px] font-medium text-slate-400 block">AI Research Summary</span>
                  <p className="text-[11px] text-slate-300 leading-relaxed">
                    {job.companyResearch.research_summary}
                  </p>
                </div>
              )}

              {/* GCC Profile if available */}
              {job.gcc_profile && (
                <div className="pt-2 border-t border-white/[0.06] space-y-1.5 text-[11px]">
                  <span className="text-[10px] font-mono uppercase text-slate-500 block">GCC Qualification</span>
                  <div className="grid grid-cols-2 gap-2 font-mono text-[10px]">
                    <div>
                      <span className="text-slate-500">HQ Country: </span>
                      <span className="text-slate-300">{job.gcc_profile.parent_hq_country || "N/A"}</span>
                    </div>
                    <div>
                      <span className="text-slate-500">Global Size: </span>
                      <span className="text-slate-300">{job.gcc_profile.global_headcount || "N/A"}</span>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      <EmailThreadActionModal
        isOpen={Boolean(activeModal)}
        onClose={() => setActiveModal(null)}
        thread={activeModal?.thread || null}
        initialMode={activeModal?.mode || "reply"}
        alternateContacts={job.alternateContacts || []}
        jobDescription={job.Description || ""}
        onSent={() => refetch()}
      />
    </div>
  );
}
