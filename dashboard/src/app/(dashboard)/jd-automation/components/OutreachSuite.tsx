"use client";

import React, { useState, useEffect } from "react";
import {
  Building2,
  Mail,
  Phone,
  ExternalLink,
  Send,
  Loader2,
  PhoneCall,
  Copy,
  MessageSquare,
  Sparkles,
  CheckCircle2,
  FileText,
  RefreshCw,
  AlertCircle
} from "lucide-react";

const LinkedinIcon = ({ className = "w-4 h-4" }: { className?: string }) => (
  <svg className={className} fill="currentColor" viewBox="0 0 24 24">
    <path d="M19 3a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h14m-.5 15.5v-5.3a3.26 3.26 0 0 0-3.26-3.26c-.85 0-1.84.52-2.28 1.3v-1.11h-2.79v8.37h2.79v-4.93c0-.77.62-1.4 1.39-1.4a1.4 1.4 0 0 1 1.4 1.4v4.93h2.75M6.88 8.56a1.68 1.68 0 0 0 1.68-1.68c0-.93-.75-1.69-1.68-1.69a1.69 1.69 0 0 0-1.69 1.69c0 .93.76 1.68 1.69 1.68m1.39 9.94v-8.37H5.5v8.37h2.77z" />
  </svg>
);

import { toast } from "react-hot-toast";
import { HRContact, ParseResponse } from "../types";
import { useAppSelector } from "@/lib/store/hooks";
import JdLinkedinOutreachTab from "./JdLinkedinOutreachTab";

import { useSendOutreachEmailMutation } from "@/lib/store/api/emailConfigApi";
import { useSendPhoneOutreachMutation } from "@/lib/store/api/outreachApi";
import {
  useGenerateTailoredResumeMutation,
  useGetTailoredResumeQuery,
  useWriteOutreachMessageMutation,
  TailoredResume,
} from "@/lib/store/api/jdAutomationApi";

interface OutreachSuiteProps {
  result: ParseResponse;
  selectedContact: HRContact | null;
  setSelectedContact: (contact: HRContact | null) => void;
  onJobStatusUpdate?: (newStatus: string) => void;
}

export default function OutreachSuite({
  result,
  selectedContact,
  setSelectedContact,
  onJobStatusUpdate
}: OutreachSuiteProps) {
  const reduxInitialUrl = useAppSelector((state) => state.jdAutomation.initialJdUrl);
  const [activeTab, setActiveTab] = useState<"email" | "whatsapp" | "linkedin">("email");

  const [writeMessage, { isLoading: writingMessage }] = useWriteOutreachMessageMutation();
  const [writingKind, setWritingKind] = useState<"email" | "whatsapp" | null>(null);
  const [sendOutreachEmail] = useSendOutreachEmailMutation();
  const [sendPhoneOutreach] = useSendPhoneOutreachMutation();

  // Email state
  const [emailTo, setEmailTo] = useState(
    selectedContact?.proEmail || selectedContact?.linkedinEmail || result.extractedEmail || ""
  );
  const [emailCc, setEmailCc] = useState("");
  const [emailBcc, setEmailBcc] = useState("");
  const [emailSubject, setEmailSubject] = useState(result.emailDraft?.subject || "");
  const [emailBody, setEmailBody] = useState(result.emailDraft?.body || "");
  const [sendingEmail, setSendingEmail] = useState(false);

  // WhatsApp state
  const [phoneTo, setPhoneTo] = useState(
    selectedContact?.proPhone || selectedContact?.phone || result.extractedPhone || ""
  );
  const [whatsappBody, setWhatsappBody] = useState(result.whatsappDraft || "");
  const [launchingWhatsApp, setLaunchingWhatsApp] = useState(false);

  // AI Refine state
  const [refinePrompt, setRefinePrompt] = useState("");
  const [refining, setRefining] = useState(false);
  const [refineStatus, setRefineStatus] = useState("");

  // Tailored resume state
  const jobReferenceUrl = result?.job?.ReferenceURL || "";
  const [resumeMode, setResumeMode] = useState<"current" | "tailored" | "none">("current");
  const [tailoredResume, setTailoredResume] = useState<TailoredResume | null>(null);
  const [tailoredResumeError, setTailoredResumeError] = useState("");

  const [generateTailoredResume, { isLoading: isGeneratingTailoredResume }] =
    useGenerateTailoredResumeMutation();

  // currentData (not data): never show another job's cached result while this job's loads
  const { currentData: tailoredResumeData } = useGetTailoredResumeQuery(
    { referenceUrl: jobReferenceUrl },
    { skip: !jobReferenceUrl }
  );

  // Follow-up detection: a job with at least one prior email outreach entry is a follow-up
  const emailHistory = (result.job?.outreach_history || []).filter((e) => e.channel === "email");
  const isFollowUp = emailHistory.length > 0;
  const lastEmailEntry = isFollowUp ? emailHistory[emailHistory.length - 1] : null;

  // A tailored resume belongs to one job: never carry it over when the job changes
  useEffect(() => {
    setTailoredResume(null);
    setTailoredResumeError("");
  }, [jobReferenceUrl]);

  useEffect(() => {
    if (tailoredResumeData?.tailoredResume) {
      setTailoredResume(tailoredResumeData.tailoredResume);
    }
  }, [tailoredResumeData]);

  // Pre-select the resume option to match the last one used, for follow-ups
  useEffect(() => {
    if (lastEmailEntry?.resume?.mode) {
      setResumeMode(lastEmailEntry.resume.mode);
    }
    // Only re-run when the job (and thus its history) changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [jobReferenceUrl]);

  // Sync state whenever result updates from background enrichment stream
  useEffect(() => {
    if (result.emailDraft?.subject && !emailSubject) {
      setEmailSubject(result.emailDraft.subject);
    } else if (result.emailDraft?.subject && emailSubject.startsWith(result.job?.Title || "") && !emailBody) {
      setEmailSubject(result.emailDraft.subject);
    }

    if (result.emailDraft?.body && !emailBody) {
      setEmailBody(result.emailDraft.body);
    } else if (result.emailDraft?.body && result.emailDraft.body !== emailBody && (!emailBody || emailBody.length < 50)) {
      setEmailBody(result.emailDraft.body);
    }

    if (result.whatsappDraft && (!whatsappBody || whatsappBody.length < 30)) {
      setWhatsappBody(result.whatsappDraft);
    }

    if (result.extractedEmail && !emailTo) {
      setEmailTo(result.extractedEmail);
    }

    if (result.extractedPhone && !phoneTo) {
      setPhoneTo(result.extractedPhone);
    }
  }, [result]);

  // Sync recipient when selected contact changes
  useEffect(() => {
    if (selectedContact) {
      const email = selectedContact.proEmail || selectedContact.linkedinEmail;
      if (email) setEmailTo(email);

      const phone = selectedContact.proPhone || selectedContact.phone;
      if (phone) setPhoneTo(phone);
    }
  }, [selectedContact]);

  const isEmailEnriching = !emailBody && (result.fastMode || result.job?.Status?.includes("Enriching") || !result.cvEvaluated);
  const isWhatsappEnriching = !whatsappBody && (result.fastMode || result.job?.Status?.includes("Enriching") || !result.cvEvaluated);

  const handleSendEmail = async () => {
    if (!emailTo.trim()) {
      toast.error("Recipient (To) email address is required");
      return;
    }

    if (resumeMode === "tailored" && !tailoredResume) {
      toast.error("Generate the tailored resume first");
      return;
    }

    setSendingEmail(true);
    try {
      const companyClean = result?.job?.Company || (selectedContact ? selectedContact.company_name : null) || "Company";
      const titleClean = result?.job?.Title || (selectedContact ? selectedContact.job_title : null) || "Role";
      const folderName = `${companyClean.replace(/[^a-zA-Z0-9]/g, '_')}_${titleClean.replace(/[^a-zA-Z0-9]/g, '_')}`;

      const res = await sendOutreachEmail({
        contactEmail: emailTo.trim(),
        cc: emailCc.trim(),
        bcc: emailBcc.trim(),
        subject: emailSubject,
        emailBody,
        jobTitle: titleClean,
        company: companyClean,
        folderName,
        referenceUrl: result?.job?.ReferenceURL || "",
        resumeMode,
        ...(isFollowUp ? { forceSend: true } : {}),
        ...(resumeMode === "tailored" && tailoredResume
          ? { tailoredResumePublicId: tailoredResume.publicId }
          : {})
      }).unwrap();

      if (res.success) {
        toast.success(
          res.attachmentName
            ? `Outreach email sent to ${emailTo.trim()} with ${res.attachmentName} attached!`
            : `Outreach email successfully sent to ${emailTo.trim()}!`
        );
        if (onJobStatusUpdate) onJobStatusUpdate("Outreach Sent");
      } else {
        toast.error("Failed to send outreach email.");
      }
    } catch (err: any) {
      if (err?.data?.alreadySent) {
        toast.error(
          `You've already emailed ${emailTo.trim()} for this job. Load it from History and send as a follow-up to email again.`
        );
      } else {
        toast.error("Error sending email: " + (err?.data?.error || err.message));
      }
    } finally {
      setSendingEmail(false);
    }
  };

  const handleGenerateTailoredResume = async (force = false) => {
    setTailoredResumeError("");
    try {
      const companyClean = result?.job?.Company || (selectedContact ? selectedContact.company_name : null) || "Company";
      const titleClean = result?.job?.Title || (selectedContact ? selectedContact.job_title : null) || "Role";

      const res = await generateTailoredResume({
        jobTitle: titleClean,
        company: companyClean,
        jobDescription: result?.job?.Description || "",
        referenceUrl: jobReferenceUrl,
        ...(force ? { force: true } : {})
      }).unwrap();

      if (res.success && res.tailoredResume) {
        setTailoredResume(res.tailoredResume);
        toast.success(
          res.tailoredResume.reused
            ? "Reused a matching tailored resume for this JD!"
            : "Tailored resume generated!"
        );
      } else {
        throw new Error("Tailored resume generation did not return a result.");
      }
    } catch (err: any) {
      const message = err?.data?.error || err.message || "Failed to generate tailored resume.";
      setTailoredResumeError(message);
      toast.error(message);
    }
  };

  const handleNewVariant = async (kind: "email" | "whatsapp") => {
    setWritingKind(kind);
    try {
      const res = await writeMessage({
        kind,
        title: result.job?.Title || "",
        company: result.job?.Company || "",
        description: result.job?.Description || "",
        research: result.companyDetail || result.job?.companyDetail || "",
        recruiter: selectedContact
          ? { name: `${selectedContact.firstName || ""} ${selectedContact.lastName || ""}`.trim(), title: selectedContact.job_title || "" }
          : null,
        currentDraft: kind === "email" ? emailBody : whatsappBody,
      }).unwrap();
      if (kind === "email") {
        if (res.subject) setEmailSubject(res.subject);
        setEmailBody(res.body);
      } else {
        setWhatsappBody(res.body);
      }
      if (res.source === "template") {
        toast("AI could not produce a clean draft, used the saved template.", { icon: "ℹ️" });
      } else {
        toast.success("New variant written.");
      }
    } catch (err) {
      toast.error((err as { data?: { error?: string } })?.data?.error || "Failed to write the message.");
    } finally {
      setWritingKind(null);
    }
  };

  const handleLaunchWhatsApp = async () => {
    if (!phoneTo.trim()) {
      toast.error("Recipient phone number is required for WhatsApp outreach.");
      return;
    }

    setLaunchingWhatsApp(true);
    try {
      const companyClean = result?.job?.Company || (selectedContact ? selectedContact.company_name : null) || "Company";
      const titleClean = result?.job?.Title || (selectedContact ? selectedContact.job_title : null) || "Role";

      const res = await sendPhoneOutreach({
        contactPhone: phoneTo.trim(),
        messageText: whatsappBody,
        jobTitle: titleClean,
        company: companyClean,
        referenceUrl: result?.job?.ReferenceURL || "",
        channel: "whatsapp"
      }).unwrap();

      if (res.success) {
        toast.success(`Opening WhatsApp Chat with ${phoneTo.trim()}...`);
        if (res.waUrl) window.open(res.waUrl, '_blank');
        if (onJobStatusUpdate) onJobStatusUpdate("Outreach Sent (WhatsApp)");
      } else {
        toast.error("Failed to launch WhatsApp outreach.");
      }
    } catch (err: any) {
      toast.error("Error launching WhatsApp: " + (err?.data?.error || err.message));
    } finally {
      setLaunchingWhatsApp(false);
    }
  };

  const handleRefineEmail = async () => {
    if (!refinePrompt.trim()) {
      toast.error("Please enter refinement instructions");
      return;
    }
    if (!emailBody.trim()) {
      toast.error("There is no email content to refine");
      return;
    }

    setRefining(true);
    setRefineStatus("Initiating refinement request...");

    try {
      const res = await fetch("/api/jd-automation/prompt", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          context: emailBody,
          prompt: refinePrompt.trim(),
          channel: "email"
        })
      });

      if (!res.ok) throw new Error(`Server returned error: ${res.statusText}`);
      if (!res.body) throw new Error("No response body received from server");

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let accumulated = '';
      let hasStartedRefining = false;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() || '';

        for (const line of lines) {
          if (!line.trim()) continue;
          try {
            const parsed = JSON.parse(line);
            if (parsed.status === 'connecting' || parsed.status === 'generating') {
              setRefineStatus(parsed.message);
            } else if (parsed.status === 'chunk') {
              accumulated += parsed.text;
              if (!hasStartedRefining) {
                hasStartedRefining = true;
                setEmailBody(parsed.text);
                setRefineStatus("Streaming refined email body...");
              } else {
                setEmailBody(accumulated);
              }
            } else if (parsed.status === 'done') {
              setRefineStatus(parsed.message);
              setEmailBody((currentBody) => {
                let cleaned = currentBody.trim();
                if (cleaned.startsWith("```")) {
                  const firstNewLine = cleaned.indexOf("\n");
                  cleaned = firstNewLine !== -1 ? cleaned.substring(firstNewLine + 1) : cleaned.replace(/^```[a-zA-Z]*/, "");
                }
                if (cleaned.endsWith("```")) {
                  cleaned = cleaned.substring(0, cleaned.length - 3);
                }
                return cleaned.trim();
              });
              toast.success("Email refined successfully!");
            } else if (parsed.status === 'error') {
              throw new Error(parsed.message);
            }
          } catch (e: any) {
            if (e.message && line.includes('"status":"error"')) throw e;
          }
        }
      }
      setRefinePrompt("");
    } catch (err: any) {
      setRefineStatus(`Failed: ${err.message}`);
      toast.error(err.message || "An error occurred during refinement.");
    } finally {
      setRefining(false);
    }
  };

  const rawJdUrl = 
    result.job?.ReferenceURL || 
    (result.job as any)?.url || 
    (result.job as any)?.ReferenceUrl || 
    result.companyResearch?.source_url || 
    result.companyResearch?.sourceUrl ||
    reduxInitialUrl;

  const originalJdUrl = rawJdUrl && typeof rawJdUrl === "string" && (rawJdUrl.startsWith("http") || rawJdUrl.includes(".")) && !rawJdUrl.includes("undefined")
    ? (rawJdUrl.startsWith("http") ? rawJdUrl : `https://${rawJdUrl}`)
    : null;

  return (
    <div className="space-y-8">
      {/* Recruiter Outreach Pipeline Selector */}
      <div className="bg-slate-900/40 backdrop-blur-md border border-slate-800/85 rounded-2xl p-6 space-y-4">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <h3 className="text-lg font-bold text-white flex items-center gap-1.5">
            <Building2 className="text-amber-400" size={18} />
            Recruiter Outreach Pipeline
          </h3>
          {originalJdUrl && (
            <a
              href={originalJdUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-950 hover:bg-slate-800 border border-slate-800 text-slate-300 hover:text-amber-300 text-xs font-semibold transition-all cursor-pointer shadow-sm"
              title="Open original job posting in a new tab"
            >
              <ExternalLink size={12} className="text-amber-400" />
              Original JD
            </a>
          )}
        </div>

        <div className="space-y-3">
          {result.extractedEmail && (!result.matchedContacts || result.matchedContacts.length === 0) && (
            <div 
              onClick={() => {
                const contact = {
                  firstName: "HR",
                  lastName: "Recruiter (Email)",
                  company_name: result.job?.Company || "Company",
                  proEmail: result.extractedEmail,
                  job_title: "Hiring/Recruiting Team"
                };
                setSelectedContact(contact);
                setEmailTo(result.extractedEmail || "");
                setActiveTab("email");
              }}
              className={`p-3.5 rounded-xl border transition-all cursor-pointer flex items-center justify-between ${
                selectedContact?.proEmail === result.extractedEmail
                  ? "bg-amber-600/10 border-amber-500"
                  : "bg-slate-950/60 border-slate-800/80 hover:border-slate-700"
              }`}
            >
              <div className="flex items-center gap-3">
                <div className="w-8 h-8 rounded-lg bg-amber-500/10 flex items-center justify-center border border-amber-500/30 text-amber-400">
                  <Mail size={14} />
                </div>
                <div>
                  <div className="text-xs font-extrabold text-white">Extracted Email Recruiter</div>
                  <div className="text-[10px] text-slate-400 font-mono mt-0.5">{result.extractedEmail}</div>
                </div>
              </div>
              <span className="text-[10px] font-mono text-amber-400 uppercase font-bold">Email Extracted</span>
            </div>
          )}

          {result.extractedPhone && (
            <div 
              onClick={() => {
                const contact = {
                  firstName: "HR",
                  lastName: "Recruiter (WhatsApp)",
                  company_name: result.job?.Company || "Company",
                  proPhone: result.extractedPhone,
                  phone: result.extractedPhone,
                  job_title: "Hiring/Recruiting Team"
                };
                setSelectedContact(contact);
                setPhoneTo(result.extractedPhone || "");
                setActiveTab("whatsapp");
              }}
              className={`p-3.5 rounded-xl border transition-all cursor-pointer flex items-center justify-between ${
                phoneTo === result.extractedPhone
                  ? "bg-emerald-600/10 border-emerald-500"
                  : "bg-slate-950/60 border-slate-800/80 hover:border-slate-700"
              }`}
            >
              <div className="flex items-center gap-3">
                <div className="w-8 h-8 rounded-lg bg-emerald-500/10 flex items-center justify-center border border-emerald-500/30 text-emerald-400">
                  <Phone size={14} />
                </div>
                <div>
                  <div className="text-xs font-extrabold text-white">Extracted WhatsApp Contact</div>
                  <div className="text-[10px] text-slate-400 font-mono mt-0.5">{result.extractedPhone}</div>
                </div>
              </div>
              <span className="text-[10px] font-mono text-emerald-400 uppercase font-bold">WhatsApp Direct</span>
            </div>
          )}

          {result.matchedContacts && result.matchedContacts.length > 0 ? (
            result.matchedContacts.map((contact, i) => {
              const email = contact.proEmail || contact.linkedinEmail || "";
              const phoneNum = contact.proPhone || contact.phone || "";
              const isSelected = (selectedContact?.proEmail === contact.proEmail && contact.proEmail) ||
                                 (selectedContact?.proPhone === contact.proPhone && contact.proPhone);
              
              return (
                <div
                  key={i}
                  onClick={() => {
                    setSelectedContact(contact);
                    if (email) setEmailTo(email);
                    if (phoneNum) setPhoneTo(phoneNum);
                  }}
                  className={`p-3.5 rounded-xl border transition-all cursor-pointer flex items-center justify-between ${
                    isSelected
                      ? "bg-amber-600/10 border-amber-500"
                      : "bg-slate-950/60 border-slate-800/80 hover:border-slate-700"
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <div className="w-9 h-9 rounded-full bg-slate-900 border border-slate-800 flex items-center justify-center font-bold text-xs text-amber-400">
                      {contact.firstName ? contact.firstName[0] : "H"}
                      {contact.lastName ? contact.lastName[0] : "R"}
                    </div>
                    <div>
                      <div className="text-xs font-bold text-white">
                        {contact.firstName} {contact.lastName}
                      </div>
                      {email && <div className="text-[10px] text-slate-400 font-mono mt-0.5">{email}</div>}
                      {phoneNum && <div className="text-[10px] text-emerald-400 font-mono mt-0.5">📞 {phoneNum}</div>}
                      <div className="text-[9px] font-bold text-slate-500 mt-0.5">{contact.job_title || "HR Recruiter"}</div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    {contact.linkedinUrl && (
                      <a
                        href={contact.linkedinUrl}
                        target="_blank"
                        rel="noreferrer"
                        onClick={(e) => e.stopPropagation()}
                        className="text-slate-500 hover:text-slate-300"
                      >
                        <ExternalLink size={14} />
                      </a>
                    )}
                    <span className="text-[10px] font-bold font-mono px-2 py-0.5 rounded bg-emerald-950/80 border border-emerald-850/80 text-emerald-400">
                      Available to Apply Now
                    </span>
                  </div>
                </div>
              );
            })
          ) : (
            !result.extractedEmail && !result.extractedPhone && (
              <div className="bg-slate-950/50 p-4 rounded-xl border border-slate-800/80 text-center text-xs text-slate-500">
                No database HR matching contacts found for {result.job?.Company || "Company"}.
              </div>
            )
          )}
        </div>
      </div>

      {/* Outreach Editor Suite Card */}
      <div className="bg-slate-900/40 backdrop-blur-md border border-slate-800/85 rounded-2xl p-6 space-y-6">
        
        {/* Channel Switcher Tabs */}
        <div className="flex items-center justify-between border-b border-slate-800/60 pb-4">
          <div className="flex gap-3">
            <button
              type="button"
              onClick={() => setActiveTab("email")}
              className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all ${
                activeTab === "email"
                  ? "bg-amber-500/20 text-amber-400 border border-amber-500/40 shadow-lg shadow-amber-500/10"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              <Mail size={14} />
              Email Outreach
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("whatsapp")}
              className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all ${
                activeTab === "whatsapp"
                  ? "bg-emerald-500/20 text-emerald-400 border border-emerald-500/40 shadow-lg shadow-emerald-500/10"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              <Phone size={14} />
              WhatsApp Direct Pitch
              {result.extractedPhone && (
                <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping"></span>
              )}
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("linkedin")}
              className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all ${
                activeTab === "linkedin"
                  ? "bg-blue-500/20 text-blue-400 border border-blue-500/40 shadow-lg shadow-blue-500/10"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              <LinkedinIcon className="w-3.5 h-3.5" />
              LinkedIn Outreach
              {selectedContact?.linkedinUrl && (
                <span className="w-2 h-2 rounded-full bg-blue-400 animate-ping"></span>
              )}
            </button>
          </div>

          <span className="text-[9px] font-mono text-slate-500 hidden sm:inline">CV Attachment & Pitch Supported</span>
        </div>

        {/* TAB 1: EMAIL OUTREACH EDITOR */}
        {activeTab === "email" && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="space-y-1">
                <label className="text-[11px] font-bold text-slate-400 uppercase tracking-wide">To (Recipient Email)</label>
                <input
                  type="email"
                  value={emailTo}
                  onChange={(e) => setEmailTo(e.target.value)}
                  placeholder="hr@company.com"
                  className="w-full bg-slate-950 border border-slate-800 hover:border-slate-700 focus:border-amber-500 rounded-xl px-3 py-2.5 text-xs text-white placeholder-slate-500 outline-none transition-all"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-bold text-slate-400 uppercase tracking-wide">CC (Optional)</label>
                <input
                  type="text"
                  value={emailCc}
                  onChange={(e) => setEmailCc(e.target.value)}
                  placeholder="cc@company.com"
                  className="w-full bg-slate-950 border border-slate-800 hover:border-slate-700 focus:border-amber-500 rounded-xl px-3 py-2.5 text-xs text-white placeholder-slate-500 outline-none transition-all"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-bold text-slate-400 uppercase tracking-wide">BCC (Optional)</label>
                <input
                  type="text"
                  value={emailBcc}
                  onChange={(e) => setEmailBcc(e.target.value)}
                  placeholder="bcc@company.com"
                  className="w-full bg-slate-950 border border-slate-800 hover:border-slate-700 focus:border-amber-500 rounded-xl px-3 py-2.5 text-xs text-white placeholder-slate-500 outline-none transition-all"
                />
              </div>
            </div>

            <div className="space-y-4">
              <div className="space-y-1">
                <label className="text-[11px] font-bold text-slate-400 uppercase tracking-wide">Subject Line</label>
                <input
                  type="text"
                  value={emailSubject}
                  onChange={(e) => setEmailSubject(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 hover:border-slate-700 focus:border-amber-500 rounded-xl px-3 py-2.5 text-xs text-white placeholder-slate-500 outline-none transition-all"
                />
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <label className="text-[11px] font-bold text-slate-400 uppercase tracking-wide">Email Content Body</label>
                  <button
                    type="button"
                    onClick={() => handleNewVariant("email")}
                    disabled={writingMessage}
                    className="text-[11px] font-bold text-amber-400 hover:text-amber-300 disabled:opacity-50 flex items-center gap-1 transition-all cursor-pointer"
                  >
                    {writingMessage && writingKind === "email" ? <Loader2 className="w-3 h-3 animate-spin" /> : <RefreshCw size={11} />}
                    New variant
                  </button>
                  {isEmailEnriching && (
                    <span className="text-[10px] font-mono text-amber-400 flex items-center gap-1 animate-pulse">
                      <Sparkles size={11} className="animate-spin" /> Drafting tailored pitch...
                    </span>
                  )}
                </div>

                {isEmailEnriching ? (
                  <div className="w-full bg-slate-950/80 border border-slate-800/80 rounded-xl p-5 space-y-3 animate-pulse">
                    <div className="h-3.5 bg-slate-800/70 rounded-md w-1/4"></div>
                    <div className="space-y-2 py-2">
                      <div className="h-3 bg-slate-800/50 rounded-md w-full"></div>
                      <div className="h-3 bg-slate-800/50 rounded-md w-11/12"></div>
                      <div className="h-3 bg-slate-800/50 rounded-md w-4/5"></div>
                    </div>
                    <div className="space-y-2 py-2">
                      <div className="h-3 bg-slate-800/50 rounded-md w-full"></div>
                      <div className="h-3 bg-slate-800/50 rounded-md w-3/4"></div>
                    </div>
                    <div className="pt-2 flex items-center justify-between">
                      <div className="h-3 bg-slate-800/60 rounded-md w-32"></div>
                      <span className="text-[10px] font-mono text-slate-500">Generating pitch content...</span>
                    </div>
                  </div>
                ) : (
                  <textarea
                    rows={12}
                    value={emailBody}
                    onChange={(e) => setEmailBody(e.target.value)}
                    placeholder="Drafting tailored outreach email..."
                    className="w-full bg-slate-950 border border-slate-800 hover:border-slate-700 focus:border-amber-500 rounded-xl p-3.5 text-xs text-white placeholder-slate-500 outline-none transition-all resize-y font-sans leading-relaxed"
                  />
                )}
              </div>

              {/* Refine email body input */}
              <div className="bg-slate-900/50 border border-slate-800/80 rounded-xl p-4 space-y-3">
                <div className="flex items-center gap-2 text-[11px] font-bold text-amber-500 uppercase tracking-wide">
                  <Sparkles className="w-3.5 h-3.5 animate-pulse" />
                  <span>AI Email Refiner (Ollama)</span>
                </div>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={refinePrompt}
                    onChange={(e) => setRefinePrompt(e.target.value)}
                    placeholder="Ask AI to refine this email (e.g., 'make it more professional', 'make it shorter')"
                    disabled={refining}
                    className="flex-1 bg-slate-950 border border-slate-800 hover:border-slate-700 focus:border-amber-500 rounded-xl px-3 py-2 text-xs text-white placeholder-slate-500 outline-none transition-all disabled:opacity-50"
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        handleRefineEmail();
                      }
                    }}
                  />
                  <button
                    type="button"
                    onClick={handleRefineEmail}
                    disabled={refining || !refinePrompt.trim()}
                    className="bg-amber-500 hover:bg-amber-600 disabled:bg-slate-800 disabled:text-slate-650 text-slate-950 font-bold px-4 py-2 rounded-xl text-xs flex items-center gap-1.5 transition-all active:scale-95 disabled:pointer-events-none"
                  >
                    {refining ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles size={12} />}
                    Refine
                  </button>
                </div>
                {refineStatus && (
                  <div className="flex items-center gap-2 text-[11px] text-slate-400 bg-slate-950/50 p-2 rounded-lg border border-slate-800/40">
                    {refining ? (
                      <Loader2 className="w-3 h-3 text-amber-500 animate-spin" />
                    ) : (
                      <CheckCircle2 className="w-3 h-3 text-emerald-500" />
                    )}
                    <span>{refineStatus}</span>
                  </div>
                )}
              </div>

              {/* Resume attachment selector */}
              <div className="bg-slate-900/50 border border-slate-800/80 rounded-xl p-4 space-y-3">
                <div className="flex items-center gap-2 text-[11px] font-bold text-amber-500 uppercase tracking-wide">
                  <FileText className="w-3.5 h-3.5" />
                  <span>Resume Attachment</span>
                </div>

                {isFollowUp && (
                  <div className="text-[11px] text-slate-300 bg-slate-950/60 border border-slate-800/80 rounded-lg px-3 py-2">
                    <span className="font-bold text-slate-400 uppercase tracking-wide text-[10px] mr-1.5">Last used resume:</span>
                    {lastEmailEntry?.resume ? (
                      lastEmailEntry.resume.mode === "tailored" ? (
                        <span>Tailored — {lastEmailEntry.resume.filename || "tailored resume"}{lastEmailEntry.sentAt ? `, sent ${new Date(lastEmailEntry.sentAt).toLocaleDateString()}` : ""}</span>
                      ) : lastEmailEntry.resume.mode === "none" ? (
                        <span>No attachment{lastEmailEntry.sentAt ? `, sent ${new Date(lastEmailEntry.sentAt).toLocaleDateString()}` : ""}</span>
                      ) : (
                        <span>Original resume{lastEmailEntry.sentAt ? `, sent ${new Date(lastEmailEntry.sentAt).toLocaleDateString()}` : ""}</span>
                      )
                    ) : (
                      <span>Not recorded</span>
                    )}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <button
                    type="button"
                    onClick={() => setResumeMode("current")}
                    className={`text-left p-3 rounded-xl border transition-all ${
                      resumeMode === "current"
                        ? "bg-amber-600/10 border-amber-500"
                        : "bg-slate-950/60 border-slate-800/80 hover:border-slate-700"
                    }`}
                  >
                    <div className="text-xs font-bold text-white">Current resume</div>
                    <div className="text-[10px] text-slate-400 mt-0.5">
                      Your uploaded resume is attached
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setResumeMode("tailored")}
                    className={`text-left p-3 rounded-xl border transition-all ${
                      resumeMode === "tailored"
                        ? "bg-amber-600/10 border-amber-500"
                        : "bg-slate-950/60 border-slate-800/80 hover:border-slate-700"
                    }`}
                  >
                    <div className="text-xs font-bold text-white">Tailored for this job</div>
                    <div className="text-[10px] text-slate-400 mt-0.5">
                      AI rewrites your resume for this JD; stored in Cloudinary
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setResumeMode("none")}
                    className={`text-left p-3 rounded-xl border transition-all ${
                      resumeMode === "none"
                        ? "bg-amber-600/10 border-amber-500"
                        : "bg-slate-950/60 border-slate-800/80 hover:border-slate-700"
                    }`}
                  >
                    <div className="text-xs font-bold text-white">No attachment</div>
                    <div className="text-[10px] text-slate-400 mt-0.5">
                      Send this email without a resume file
                    </div>
                  </button>
                </div>

                {resumeMode === "tailored" && (
                  <div className="pt-1">
                    {!tailoredResume ? (
                      <div className="space-y-2">
                        <button
                          type="button"
                          onClick={() => handleGenerateTailoredResume(false)}
                          disabled={isGeneratingTailoredResume}
                          className="bg-amber-500 hover:bg-amber-600 disabled:bg-slate-800 disabled:text-slate-650 text-slate-950 font-bold px-4 py-2 rounded-xl text-xs flex items-center gap-1.5 transition-all active:scale-95 disabled:pointer-events-none"
                        >
                          {isGeneratingTailoredResume ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Sparkles size={12} />
                          )}
                          Generate tailored resume
                        </button>
                        {isGeneratingTailoredResume && (
                          <div className="flex items-center gap-2 text-[11px] text-slate-400 bg-slate-950/50 p-2 rounded-lg border border-slate-800/40">
                            <Loader2 className="w-3 h-3 text-amber-500 animate-spin" />
                            <span>Generating your tailored resume (AI rewrite + PDF render + upload can take up to ~40s)...</span>
                          </div>
                        )}
                        {tailoredResumeError && (
                          <div className="flex items-center gap-2 text-[11px] text-red-400 bg-red-950/20 p-2 rounded-lg border border-red-900/40">
                            <AlertCircle className="w-3 h-3" />
                            <span>{tailoredResumeError}</span>
                          </div>
                        )}
                      </div>
                    ) : (
                      <div className="space-y-2">
                        <div className="flex items-center gap-3 bg-slate-950/60 border border-slate-800/80 rounded-xl p-3">
                          <a
                            href={tailoredResume.previewUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            title="Open page 1 preview"
                            className="shrink-0"
                          >
                            <img
                              src={tailoredResume.previewUrl}
                              alt="Tailored resume page 1 preview"
                              className="w-12 h-16 object-cover rounded-lg border border-slate-800 bg-slate-900"
                            />
                          </a>
                          <div className="min-w-0 flex-1">
                            <div className="text-xs font-bold text-white truncate">{tailoredResume.filename}</div>
                            <div className="text-[10px] text-slate-400 font-mono mt-0.5">
                              Generated {new Date(tailoredResume.createdAt).toLocaleString()}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleGenerateTailoredResume(true)}
                            disabled={isGeneratingTailoredResume}
                            className="shrink-0 bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-300 px-3 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-all active:scale-95 disabled:opacity-50 disabled:pointer-events-none"
                          >
                            {isGeneratingTailoredResume ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <RefreshCw size={12} className="text-amber-400" />
                            )}
                            Regenerate
                          </button>
                        </div>

                        {tailoredResume.reused && (
                          <div className="bg-amber-950/20 border border-amber-900/40 rounded-xl p-3 space-y-2">
                            <div className="text-[11px] text-amber-300 flex items-center gap-1.5">
                              <Sparkles size={11} />
                              <span>
                                Reused from {tailoredResume.reusedFrom?.jobTitle || "a similar role"} at {tailoredResume.reusedFrom?.company || "another company"}
                                {typeof tailoredResume.similarity === "number"
                                  ? ` — ${Math.round(tailoredResume.similarity * 100)}% JD match`
                                  : ""}
                              </span>
                            </div>
                            {tailoredResume.jdKeys && tailoredResume.jdKeys.length > 0 && (
                              <div className="space-y-1">
                                <span className="text-[9px] font-bold text-slate-500 uppercase tracking-wide">Matched on</span>
                                <div className="flex flex-wrap gap-1.5">
                                  {tailoredResume.jdKeys.slice(0, 8).map((key, i) => (
                                    <span key={i} className="text-[10px] font-mono px-2 py-0.5 rounded bg-slate-900 border border-slate-800 text-slate-300">
                                      {key}
                                    </span>
                                  ))}
                                </div>
                              </div>
                            )}
                            <button
                              type="button"
                              onClick={() => handleGenerateTailoredResume(true)}
                              disabled={isGeneratingTailoredResume}
                              className="bg-slate-900 hover:bg-slate-800 border border-slate-800 text-amber-300 px-3 py-1.5 rounded-lg text-[11px] font-semibold flex items-center gap-1.5 transition-all active:scale-95 disabled:opacity-50 disabled:pointer-events-none"
                            >
                              {isGeneratingTailoredResume ? (
                                <Loader2 className="w-3 h-3 animate-spin" />
                              ) : (
                                <Sparkles size={11} />
                              )}
                              Generate a fresh one
                            </button>
                          </div>
                        )}
                      </div>
                    )}
                    {tailoredResumeError && tailoredResume && (
                      <div className="flex items-center gap-2 mt-2 text-[11px] text-red-400 bg-red-950/20 p-2 rounded-lg border border-red-900/40">
                        <AlertCircle className="w-3 h-3" />
                        <span>{tailoredResumeError}</span>
                      </div>
                    )}
                  </div>
                )}
              </div>

              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={handleSendEmail}
                  disabled={sendingEmail}
                  className="bg-gradient-to-r from-emerald-500 to-emerald-600 hover:from-emerald-600 hover:to-emerald-700 text-slate-950 font-bold px-6 py-2.5 rounded-xl flex items-center gap-2 transition-all active:scale-95 disabled:opacity-50 disabled:pointer-events-none shadow-lg shadow-emerald-500/10 text-xs"
                >
                  {sendingEmail ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send size={14} />}
                  {isFollowUp ? "Send Follow-up Email" : "Shoot Outreach Email"}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: WHATSAPP DIRECT PITCH EDITOR */}
        {activeTab === "whatsapp" && (
          <div className="space-y-4">
            <div className="space-y-1">
              <label className="text-[11px] font-bold text-slate-400 uppercase tracking-wide">Contact Phone / WhatsApp Number</label>
              <div className="flex gap-3">
                <input
                  type="text"
                  value={phoneTo}
                  onChange={(e) => setPhoneTo(e.target.value)}
                  placeholder="+919876543210"
                  className="flex-1 bg-slate-950 border border-slate-800 hover:border-slate-700 focus:border-emerald-500 rounded-xl px-3 py-2.5 text-xs text-emerald-400 font-mono font-bold placeholder-slate-500 outline-none transition-all"
                />
                {phoneTo && (
                  <a
                    href={`tel:${phoneTo}`}
                    className="bg-slate-950 hover:bg-slate-900 border border-slate-800 text-slate-300 px-3 py-2.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-all"
                    title="Direct Phone Call"
                  >
                    <PhoneCall size={14} className="text-emerald-400" />
                    <span className="hidden sm:inline">Call</span>
                  </a>
                )}
              </div>
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <label className="text-[11px] font-bold text-slate-400 uppercase tracking-wide">WhatsApp Pitch Text</label>
                <button
                  type="button"
                  onClick={() => handleNewVariant("whatsapp")}
                  disabled={writingMessage}
                  className="text-[11px] font-bold text-emerald-400 hover:text-emerald-300 disabled:opacity-50 flex items-center gap-1 transition-all cursor-pointer"
                >
                  {writingMessage && writingKind === "whatsapp" ? <Loader2 className="w-3 h-3 animate-spin" /> : <Sparkles size={11} />}
                  Write with AI / New variant
                </button>
                {isWhatsappEnriching && (
                  <span className="text-[10px] font-mono text-emerald-400 flex items-center gap-1 animate-pulse">
                    <Sparkles size={11} className="animate-spin" /> Drafting WhatsApp message...
                  </span>
                )}
              </div>

              {isWhatsappEnriching ? (
                <div className="w-full bg-slate-950/80 border border-slate-800/80 rounded-xl p-5 space-y-2.5 animate-pulse">
                  <div className="h-3.5 bg-slate-800/70 rounded-md w-1/3"></div>
                  <div className="h-3 bg-slate-800/50 rounded-md w-full"></div>
                  <div className="h-3 bg-slate-800/50 rounded-md w-10/12"></div>
                  <div className="h-3 bg-slate-800/50 rounded-md w-2/3"></div>
                </div>
              ) : (
                <textarea
                  rows={8}
                  value={whatsappBody}
                  onChange={(e) => setWhatsappBody(e.target.value)}
                  placeholder="Type or customize your WhatsApp pitch..."
                  className="w-full bg-slate-950 border border-slate-800 hover:border-slate-700 focus:border-emerald-500 rounded-xl p-3.5 text-xs text-white placeholder-slate-500 outline-none transition-all resize-y font-sans leading-relaxed"
                />
              )}
            </div>

            <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-2">
              <button
                type="button"
                onClick={() => {
                  if (!whatsappBody) return;
                  navigator.clipboard.writeText(whatsappBody);
                  toast.success("WhatsApp pitch copied to clipboard!");
                }}
                className="w-full sm:w-auto bg-slate-950 hover:bg-slate-900 border border-slate-800 text-slate-300 px-4 py-2.5 rounded-xl text-xs font-semibold flex items-center justify-center gap-2 transition-all active:scale-95"
              >
                <Copy size={14} className="text-amber-400" />
                Copy Pitch Text
              </button>

              <button
                type="button"
                onClick={handleLaunchWhatsApp}
                disabled={launchingWhatsApp || !phoneTo.trim()}
                className="w-full sm:w-auto bg-gradient-to-r from-emerald-500 via-emerald-600 to-teal-600 hover:from-emerald-600 hover:to-teal-700 text-slate-950 font-bold px-6 py-2.5 rounded-xl flex items-center justify-center gap-2 transition-all active:scale-95 disabled:opacity-50 disabled:pointer-events-none shadow-lg shadow-emerald-500/20 text-xs"
              >
                {launchingWhatsApp ? <Loader2 className="w-4 h-4 animate-spin" /> : <MessageSquare size={14} />}
                Open in WhatsApp (wa.me)
              </button>
            </div>
          </div>
        )}

        {/* TAB 3: LINKEDIN OUTREACH EDITOR */}
        {activeTab === "linkedin" && (
          <JdLinkedinOutreachTab
            result={result}
            selectedContact={selectedContact}
            onJobStatusUpdate={onJobStatusUpdate}
          />
        )}

      </div>
    </div>
  );
}
