"use client";

import { useState } from "react";
import {
  FileText,
  Loader2,
  Mail,
  Paperclip,
  Plus,
  RefreshCw,
  Send,
  Sparkles,
  Wand2,
  X,
} from "lucide-react";
import toast from "react-hot-toast";
import type {
  AgencyEmailThread,
  AgencyRecord,
  AgencyStaffContact,
} from "@/lib/agencies/constants";
import { useUpdateAgencyMutation } from "@/lib/store/api/agenciesApi";
import { useSendOutreachEmailMutation } from "@/lib/store/api/emailConfigApi";
import { useRunEmailThreadActionMutation } from "@/lib/store/api/emailThreadsApi";
import { useWriteOutreachMessageMutation } from "@/lib/store/api/jdAutomationApi";

interface AgencyUserContext {
  name: string;
  linkedin: string;
  phone: string;
  hasResume: boolean;
  resumeName: string;
  hasResumeKnowledgeBase: boolean;
  senderEmail: string;
  smtpConfigured: boolean;
  defaultFooter: string;
}

interface CustomAttachmentItem {
  filename: string;
  contentBase64: string;
  contentType: string;
  sizeLabel: string;
}

interface AgencyEmailWorkspaceProps {
  agency: AgencyRecord;
  staff: AgencyStaffContact[];
  threads: AgencyEmailThread[];
  userContext: AgencyUserContext;
  selectedContact: AgencyStaffContact | null;
  onRefresh: () => Promise<void> | void;
}

export default function AgencyEmailWorkspace({
  agency,
  staff,
  threads,
  userContext,
  selectedContact,
  onRefresh,
}: AgencyEmailWorkspaceProps) {
  const initialThreadId = (() => {
    if (selectedContact?.email) {
      const target = selectedContact.email.toLowerCase();
      const matching = threads.find(
        (t) =>
          t.toEmail.toLowerCase() === target ||
          t.toEmails?.some((e) => e.toLowerCase() === target)
      );
      if (matching) return matching._id;
      return "new";
    }
    return threads[0]?._id || "new";
  })();

  const [activeThreadId, setActiveThreadId] = useState<string | "new">(initialThreadId);
  const [runEmailThreadAction, { isLoading: syncing }] = useRunEmailThreadActionMutation();
  const [writeOutreachMessage, { isLoading: generatingAi }] = useWriteOutreachMessageMutation();
  const [updateAgency, { isLoading: savingFooter }] = useUpdateAgencyMutation();
  const [sendOutreachEmail, { isLoading: sending }] = useSendOutreachEmailMutation();

  // Composer state
  const [toEmail, setToEmail] = useState(
    selectedContact?.email || agency.generalEmails[0] || ""
  );
  const [recipientName, setRecipientName] = useState(
    selectedContact?.name || ""
  );
  const [recipientTitle, setRecipientTitle] = useState(
    selectedContact?.title || "IT Recruitment Consultant"
  );
  const [subject, setSubject] = useState(
    `Full Stack Developer (MERN / Next.js / AI-RAG, 2.8 yrs) - ${agency.name}`
  );
  const [bodyText, setBodyText] = useState("");
  const [attachResume, setAttachResume] = useState(true);
  const [customAttachments, setCustomAttachments] = useState<CustomAttachmentItem[]>([]);
  const [includeFooter, setIncludeFooter] = useState(agency.includeDefaultFooter !== false);
  const [footerText, setFooterText] = useState(userContext.defaultFooter);

  const activeThread =
    activeThreadId !== "new"
      ? threads.find((t) => t._id === activeThreadId) || null
      : null;

  const handleSyncInbox = async () => {
    try {
      await runEmailThreadAction({ action: "sync", lookbackDays: 30 }).unwrap();
      toast.success("Synced email threads & inbound replies.");
      await onRefresh();
    } catch (err: unknown) {
      const msg =
        (err as { data?: { error?: string } })?.data?.error ||
        (err instanceof Error ? err.message : "IMAP sync failed");
      toast.error(msg);
    }
  };

  const loadStandardAgencyTemplate = () => {
    const first = recipientName.trim().split(/\s+/)[0];
    const greeting = first && first.toLowerCase() !== agency.name.split(/\s+/)[0].toLowerCase()
      ? `Hi ${first},`
      : `Hi ${agency.name} IT Recruitment Team,`;
    const locs = agency.locations?.length ? agency.locations.join(", ") : "Chandigarh, Panchkula, Gurugram, Noida and Remote";
    const roles = agency.targetRoles?.length ? agency.targetRoles.join(" / ") : "Full Stack Developer / MERN Developer";
    setSubject(`Full Stack Developer (${userContext.name || "Akash"}) - ${roles} | ${agency.name}`);
    setBodyText(
      [
        greeting,
        "",
        "I'm a Full Stack Developer with 2.8 years of experience building and delivering production-ready applications using React.js, Next.js, Node.js, NestJS, Express, MongoDB, PostgreSQL and TypeScript.",
        "",
        "I also have hands-on experience developing AI-powered applications, RAG systems, OpenAI integrations and LLM-based automation workflows.",
        "",
        `I'm currently exploring ${roles} opportunities and would appreciate being considered for relevant openings across your IT recruitment portfolio.`,
        "",
        `Preferred locations: ${locs}.`,
        `Expected CTC: ${agency.expectedCtc || "₹11–12 LPA (negotiable)"}.`,
        "",
        "Please let me know if there are suitable opportunities or if we could connect for relevant technology mandates.",
      ].join("\n")
    );
  };

  const handleGenerateAiDraft = async (kind: "email" | "followup" | "reply") => {
    try {
      const msgs = activeThread?.messages || [];
      const lastMsg = msgs[msgs.length - 1];
      const agencyContext = [
        `Target Recruitment Agency: ${agency.name}.`,
        `Target Roles: ${agency.targetRoles.join(", ")}.`,
        `Preferred Locations: ${agency.locations.join(", ")}.`,
        `Expected CTC: ${agency.expectedCtc}.`,
        `Notes / Strategy: ${agency.strategyNote}`,
        "Use the candidate's resume knowledge base (2.8 years Full Stack: React.js, Next.js, Node.js, NestJS, Express, MongoDB, PostgreSQL, TypeScript, plus RAG / OpenAI / LLM automation). Do NOT append a signature footer because the UI appends the user's footer separately.",
      ].join("\n");

      const data = await writeOutreachMessage({
        kind,
        title: agency.targetRoles[0] || "Full Stack Developer",
        company: agency.name,
        description: agencyContext,
        recruiter: {
          name: recipientName || activeThread?.toEmail || agency.name,
          title: recipientTitle || "IT Recruitment Consultant",
        },
        previous: lastMsg
          ? {
              subject: activeThread?.subject || subject,
              body: lastMsg.bodyText,
              sentAt: lastMsg.at,
            }
          : null,
        currentDraft: bodyText.trim() || undefined,
      }).unwrap();

      if (!data.success) {
        throw new Error("AI writer failed");
      }
      if (!activeThread && data.subject) {
        setSubject(data.subject);
      }
      setBodyText(data.body || "");
      toast.success(
        userContext.hasResumeKnowledgeBase
          ? "Draft generated using your Resume Knowledge Base."
          : "Draft generated."
      );
    } catch (err: unknown) {
      const msg =
        (err as { data?: { error?: string } })?.data?.error ||
        (err instanceof Error ? err.message : "Could not generate AI draft");
      toast.error(msg);
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      toast.error("Extra attachment must be under 5 MB.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === "string" ? reader.result : "";
      setCustomAttachments((prev) => [
        ...prev,
        {
          filename: file.name,
          contentBase64: result,
          contentType: file.type || "application/octet-stream",
          sizeLabel: `${Math.max(1, Math.round(file.size / 1024))} KB`,
        },
      ]);
    };
    reader.readAsDataURL(file);
    e.target.value = "";
  };

  const handleSaveDefaultFooter = async () => {
    try {
      await updateAgency({
        id: agency._id,
        patch: {
          includeDefaultFooter: includeFooter,
          defaultFooter: footerText,
        },
      }).unwrap();
      toast.success("Footer preference saved for this agency.");
    } catch (err: unknown) {
      const msg =
        (err as { data?: { error?: string } })?.data?.error ||
        (err instanceof Error ? err.message : "Could not save footer");
      toast.error(msg);
    }
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetEmail = activeThread ? activeThread.toEmail : toEmail.trim();
    if (!targetEmail) {
      toast.error("Select or enter a recipient email.");
      return;
    }
    if (!bodyText.trim()) {
      toast.error("Write or generate an email body first.");
      return;
    }
    const finalBody =
      includeFooter && footerText.trim()
        ? `${bodyText.trim()}\n\n${footerText.trim()}`
        : bodyText.trim();

    const lastMsg = activeThread?.messages?.[activeThread.messages.length - 1];
    const inReplyTo = activeThread ? lastMsg?.messageId || activeThread.rootMessageId : undefined;
    const replySubject = activeThread
      ? activeThread.subject.toLowerCase().startsWith("re:")
        ? activeThread.subject
        : `Re: ${activeThread.subject}`
      : subject.trim();

    try {
      const data = await sendOutreachEmail({
        agencyId: agency._id,
        company: agency.name,
        jobTitle: agency.targetRoles[0] || "Full Stack Developer",
        contactEmail: targetEmail,
        subject: replySubject,
        emailBody: finalBody,
        resumeMode: attachResume ? "current" : "none",
        customAttachments: customAttachments.map((a) => ({
          filename: a.filename,
          contentBase64: a.contentBase64,
          contentType: a.contentType,
        })),
        forceSend: true,
        threadId: activeThread?._id,
        inReplyTo,
        references: activeThread?.messageIds,
      }).unwrap();

      toast.success(`Email sent to ${targetEmail}${attachResume ? " (with Resume attached)" : ""}!`);
      setBodyText("");
      setCustomAttachments([]);
      if (data.threadId) setActiveThreadId(String(data.threadId));
      await onRefresh();
    } catch (err: unknown) {
      const msg =
        (err as { data?: { error?: string } })?.data?.error ||
        (err instanceof Error ? err.message : "Failed to send email");
      toast.error(msg);
    }
  };

  const staffWithEmail = staff.filter((s) => Boolean(s.email));

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
      {/* Left Column: Email Threads List */}
      <div className="lg:col-span-4 bg-slate-950/60 border border-slate-800/80 rounded-2xl p-3.5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-bold text-slate-200 uppercase tracking-wider">
            Threads ({threads.length})
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleSyncInbox}
              disabled={syncing}
              title="Poll IMAP inbox for replies"
              className="p-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-300 cursor-pointer disabled:opacity-50"
            >
              <RefreshCw size={13} className={syncing ? "animate-spin" : ""} />
            </button>
            <button
              type="button"
              onClick={() => setActiveThreadId("new")}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold flex items-center gap-1 cursor-pointer ${
                activeThreadId === "new"
                  ? "bg-emerald-600 text-white"
                  : "bg-slate-800 hover:bg-slate-700 text-slate-200"
              }`}
            >
              <Plus size={12} /> New Email
            </button>
          </div>
        </div>

        {threads.length === 0 ? (
          <div className="p-5 text-center text-xs text-slate-500 border border-dashed border-slate-800 rounded-xl">
            No emails sent to {agency.name} yet. Use the AI composer to send your first pitch.
          </div>
        ) : (
          <div className="space-y-2 max-h-[540px] overflow-y-auto pr-1">
            {threads.map((t) => {
              const selected = activeThreadId === t._id;
              const isReplied = Boolean(t.lastInboundAt) || ["replied", "interview", "offer"].includes(t.status);
              return (
                <button
                  key={t._id}
                  type="button"
                  onClick={() => setActiveThreadId(t._id)}
                  className={`w-full text-left p-3 rounded-xl border transition-colors cursor-pointer space-y-1 ${
                    selected
                      ? "bg-emerald-500/10 border-emerald-500/40"
                      : "bg-slate-900/70 border-slate-800 hover:border-slate-700"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-mono text-slate-200 truncate">{t.toEmail}</span>
                    <span
                      className={`px-1.5 py-0.5 rounded text-[10px] font-semibold shrink-0 ${
                        isReplied
                          ? "bg-emerald-500/20 text-emerald-300"
                          : t.status === "bounced"
                            ? "bg-rose-500/20 text-rose-300"
                            : "bg-slate-800 text-slate-400"
                      }`}
                    >
                      {t.status}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-300 font-medium truncate">{t.subject}</p>
                  <p className="text-[10px] text-slate-500 font-mono">
                    {t.messages?.length || 1} msg &middot; {new Date(t.updatedAt).toLocaleDateString()}
                  </p>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Right Column: Thread Viewer + AI Composer */}
      <div className="lg:col-span-8 space-y-4">
        {/* Existing Thread Conversation */}
        {activeThread && (
          <div className="bg-slate-950/70 border border-slate-800/80 rounded-2xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-800/80">
              <div>
                <h4 className="text-sm font-bold text-white">{activeThread.subject}</h4>
                <p className="text-[11px] font-mono text-slate-400">
                  To: {activeThread.toEmail} &middot; From: {activeThread.fromEmail}
                </p>
              </div>
              {activeThread.aiAnalysis?.summary && (
                <span className="px-2.5 py-1 rounded-lg bg-indigo-500/10 border border-indigo-500/25 text-[11px] text-indigo-300">
                  AI Insight: {activeThread.aiAnalysis.summary}
                </span>
              )}
            </div>

            <div className="space-y-2.5 max-h-[300px] overflow-y-auto pr-1">
              {(activeThread.messages || []).map((msg, idx) => (
                <div
                  key={`${msg.messageId || idx}-${msg.at}`}
                  className={`p-3 rounded-xl border text-xs space-y-1 ${
                    msg.direction === "in"
                      ? "bg-emerald-950/20 border-emerald-500/30 mr-4"
                      : "bg-slate-900/80 border-slate-800 ml-4"
                  }`}
                >
                  <div className="flex items-center justify-between text-[10px] font-mono text-slate-400">
                    <span>{msg.direction === "in" ? `Reply from ${msg.from}` : `Sent from ${msg.from}`}</span>
                    <span>{new Date(msg.at).toLocaleString()}</span>
                  </div>
                  <p className="text-slate-200 whitespace-pre-wrap leading-relaxed">
                    {msg.bodyText}
                  </p>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* AI-Assisted Composer */}
        <form
          onSubmit={handleSend}
          className="bg-slate-950/70 border border-slate-800/80 rounded-2xl p-4 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Mail size={15} className="text-emerald-400" />
              <span className="text-xs font-bold text-white">
                {activeThread ? "Reply / Follow-up in Thread" : `Compose New Outreach to ${agency.name}`}
              </span>
              <span
                className={`px-2 py-0.5 rounded-full text-[10px] font-mono border ${
                  userContext.hasResumeKnowledgeBase
                    ? "bg-indigo-500/10 text-indigo-300 border-indigo-500/25"
                    : "bg-slate-800 text-slate-400 border-slate-700"
                }`}
              >
                {userContext.hasResumeKnowledgeBase ? "KB: Your Resume Loaded" : "KB: Profile Resume"}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={loadStandardAgencyTemplate}
                className="px-2.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-medium flex items-center gap-1 cursor-pointer"
              >
                <FileText size={12} /> Agency Template
              </button>
              <button
                type="button"
                disabled={generatingAi}
                onClick={() => handleGenerateAiDraft(activeThread ? "reply" : "email")}
                className="px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-[11px] font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                {generatingAi ? <Loader2 size={12} className="animate-spin" /> : <Sparkles size={12} />}
                {activeThread ? "AI Reply" : "Draft with Resume AI"}
              </button>
              {activeThread && (
                <button
                  type="button"
                  disabled={generatingAi}
                  onClick={() => handleGenerateAiDraft("followup")}
                  className="px-2.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-indigo-300 border border-indigo-500/30 text-[11px] font-semibold flex items-center gap-1 cursor-pointer disabled:opacity-60"
                >
                  {generatingAi ? <Loader2 size={12} className="animate-spin" /> : <Wand2 size={12} />} AI Follow-up
                </button>
              )}
            </div>
          </div>

          {!activeThread && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  Recipient Email
                </label>
                <input
                  type="email"
                  list={`agency-staff-${agency._id}`}
                  value={toEmail}
                  onChange={(e) => {
                    const val = e.target.value;
                    setToEmail(val);
                    const matched = staffWithEmail.find((s) => s.email.toLowerCase() === val.toLowerCase());
                    if (matched) {
                      setRecipientName(matched.name);
                      setRecipientTitle(matched.title);
                    }
                  }}
                  placeholder="recruiter@agency.com"
                  className="w-full bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white font-mono focus:outline-none focus:border-emerald-500"
                />
                <datalist id={`agency-staff-${agency._id}`}>
                  {staffWithEmail.map((s) => (
                    <option key={s.id} value={s.email}>
                      {s.name} ({s.title})
                    </option>
                  ))}
                </datalist>
              </div>
              <div className="space-y-1">
                <label className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  Subject
                </label>
                <input
                  type="text"
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  className="w-full bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-emerald-500"
                />
              </div>
            </div>
          )}

          <textarea
            rows={8}
            value={bodyText}
            onChange={(e) => setBodyText(e.target.value)}
            placeholder="Click 'Draft with Resume AI' or 'Agency Template' above, or write your personalized message here..."
            className="w-full bg-slate-900 border border-slate-800 rounded-xl px-3.5 py-2.5 text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:border-emerald-500 leading-relaxed"
          />

          {/* Attachments Row (Default Resume + Optional Custom Files) */}
          <div className="bg-slate-900/70 border border-slate-800 rounded-xl p-3 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="flex items-center gap-2 text-xs text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={attachResume}
                  onChange={(e) => setAttachResume(e.target.checked)}
                  className="rounded border-slate-700 bg-slate-950 text-emerald-500"
                />
                <Paperclip size={13} className="text-emerald-400" />
                Attach my resume by default:{" "}
                <span className="font-mono text-emerald-300">
                  {userContext.hasResume ? userContext.resumeName : "Fallback local resume"}
                </span>
              </label>

              <label className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-medium flex items-center gap-1 cursor-pointer">
                <Plus size={12} /> Add Attachment
                <input type="file" onChange={handleFileUpload} className="hidden" />
              </label>
            </div>

            {customAttachments.length > 0 && (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {customAttachments.map((att, idx) => (
                  <span
                    key={`${att.filename}-${idx}`}
                    className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg bg-slate-950 border border-slate-700 text-[11px] text-slate-300 font-mono"
                  >
                    {att.filename} ({att.sizeLabel})
                    <button
                      type="button"
                      onClick={() =>
                        setCustomAttachments((prev) => prev.filter((_, i) => i !== idx))
                      }
                      className="text-slate-500 hover:text-rose-400 cursor-pointer"
                    >
                      <X size={11} />
                    </button>
                  </span>
                ))}
              </div>
            )}
          </div>

          {/* Toggleable & Editable Footer */}
          <div className="bg-slate-900/70 border border-slate-800 rounded-xl p-3 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="flex items-center gap-2 text-xs text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeFooter}
                  onChange={(e) => setIncludeFooter(e.target.checked)}
                  className="rounded border-slate-700 bg-slate-950 text-emerald-500"
                />
                Include Footer / Signature Section
              </label>
              <button
                type="button"
                onClick={handleSaveDefaultFooter}
                disabled={savingFooter}
                className="text-[11px] text-slate-400 hover:text-emerald-300 font-mono cursor-pointer inline-flex items-center gap-1 disabled:opacity-60 disabled:cursor-not-allowed"
              >
                {savingFooter && <Loader2 size={11} className="animate-spin text-emerald-400" />}
                {savingFooter ? "Saving footer..." : "Save footer as agency default"}
              </button>
            </div>
            {includeFooter && (
              <textarea
                rows={4}
                value={footerText}
                onChange={(e) => setFooterText(e.target.value)}
                className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-[11px] font-mono text-slate-300 focus:outline-none focus:border-emerald-500"
              />
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-[11px] text-slate-500">
              {userContext.smtpConfigured
                ? `Sending as ${userContext.senderEmail}`
                : "Configure SMTP in Email settings to send live"}
            </span>
            <button
              type="submit"
              disabled={sending}
              className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-2 cursor-pointer disabled:opacity-60"
            >
              {sending ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
              {activeThread ? "Send Reply in Thread" : "Send Email"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
