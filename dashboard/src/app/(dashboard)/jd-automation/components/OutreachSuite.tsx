"use client";

import React, { useState, useEffect, useMemo, useRef } from "react";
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
  AlertCircle,
  X
} from "lucide-react";
import MultiEmailInput, { parseEmailList } from "@/components/ui/MultiEmailInput";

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
  SubjectOption,
  TailoredResume,
} from "@/lib/store/api/jdAutomationApi";
import { authorizedStreamPost } from "@/lib/store/api/streamClient";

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
  const [writingKind, setWritingKind] = useState<"email" | "whatsapp" | "subjects" | null>(null);
  const [subjectOptionsState, setSubjectOptionsState] = useState<{
    jobUrl: string;
    items: SubjectOption[];
  }>({ jobUrl: "", items: [] });
  const manualSubjectEditedRef = useRef(false);
  const [sendOutreachEmail] = useSendOutreachEmailMutation();
  const [sendPhoneOutreach] = useSendPhoneOutreachMutation();

  // Email state (multiple recipients supported for To, CC, and BCC)
  const [toEmails, setToEmails] = useState<string[]>(() => {
    const initial = selectedContact?.proEmail || selectedContact?.linkedinEmail || result.extractedEmail || "";
    return initial ? parseEmailList(initial) : [];
  });
  const [ccEmails, setCcEmails] = useState<string[]>([]);
  const [bccEmails, setBccEmails] = useState<string[]>([]);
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
    manualSubjectEditedRef.current = false;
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
      const incomingSubject = result.emailDraft?.subject;
      if (incomingSubject && (!emailSubject || (!manualSubjectEditedRef.current && incomingSubject !== emailSubject))) {
        setEmailSubject(incomingSubject);
      }

      if (result.emailDraft?.body && !emailBody) {
        setEmailBody(result.emailDraft.body);
      } else if (result.emailDraft?.body && result.emailDraft.body !== emailBody && (!emailBody || emailBody.length < 50)) {
        setEmailBody(result.emailDraft.body);
      }

      if (result.whatsappDraft && (!whatsappBody || whatsappBody.length < 30)) {
        setWhatsappBody(result.whatsappDraft);
      }

      if (result.extractedEmail && toEmails.length === 0) {
        setToEmails(parseEmailList(result.extractedEmail));
      }

      if (result.extractedPhone && !phoneTo) {
        setPhoneTo(result.extractedPhone);
      }
    }, [result]);

  // Sync recipient when selected contact changes
  useEffect(() => {
    if (selectedContact) {
      const email = selectedContact.proEmail || selectedContact.linkedinEmail;
      if (email) {
        const clean = email.trim().toLowerCase();
        setToEmails((prev) => (prev.includes(clean) ? prev : [...prev, clean]));
      }

      const phone = selectedContact.proPhone || selectedContact.phone;
      if (phone) setPhoneTo(phone);
    }
  }, [selectedContact]);

  const suggestedContacts = useMemo(() => {
    const list: { label: string; email: string }[] = [];
    const seen = new Set<string>();

    if (result.extractedEmail) {
      const em = result.extractedEmail.trim().toLowerCase();
      seen.add(em);
      list.push({ label: "Extracted JD Email", email: em });
    }

    (result.matchedContacts || []).forEach((c) => {
      const em = (c.proEmail || c.linkedinEmail || "").trim().toLowerCase();
      if (em && !seen.has(em)) {
        seen.add(em);
        const name = `${c.firstName || ""} ${c.lastName || ""}`.trim() || c.job_title || "Recruiter";
        list.push({ label: name, email: em });
      }
    });

    return list;
  }, [result.extractedEmail, result.matchedContacts]);

  const isEmailEnriching = !emailBody && (result.fastMode || result.job?.Status?.includes("Enriching") || !result.cvEvaluated);
  const isWhatsappEnriching = !whatsappBody && (result.fastMode || result.job?.Status?.includes("Enriching") || !result.cvEvaluated);

  const handleSendEmail = async () => {
    if (toEmails.length === 0) {
      toast.error("At least one recipient (To) email address is required");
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
        contactEmail: toEmails,
        to: toEmails,
        cc: ccEmails.length > 0 ? ccEmails : undefined,
        bcc: bccEmails.length > 0 ? bccEmails : undefined,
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

      const toDisplay = toEmails.join(", ");
      if (res.success) {
        toast.success(
          res.attachmentName
            ? `Outreach email sent to ${toDisplay} with ${res.attachmentName} attached!`
            : `Outreach email successfully sent to ${toDisplay}!`
        );
        if (onJobStatusUpdate) onJobStatusUpdate("Outreach Sent");
      } else {
        toast.error("Failed to send outreach email.");
      }
    } catch (err: any) {
      const toDisplay = toEmails.join(", ");
      if (err?.data?.alreadySent) {
        toast.error(
          err?.data?.error || `You've already emailed ${toDisplay} for this job. Load it from History and send as a follow-up to email again.`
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
        ...(kind === "email" ? { currentSubject: emailSubject } : {}),
      }).unwrap();
      if (kind === "email") {
        if (res.subject) {
          manualSubjectEditedRef.current = true;
          setEmailSubject(res.subject);
        }
        if (res.body) setEmailBody(res.body);
      } else if (res.body) {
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

  const handleGenerateSubjects = async () => {
    setWritingKind("subjects");
    try {
      const res = await writeMessage({
        kind: "subjects",
        title: result.job?.Title || "",
        company: result.job?.Company || "",
        description: result.job?.Description || "",
        research: result.companyDetail || result.job?.companyDetail || "",
        recruiter: selectedContact
          ? { name: `${selectedContact.firstName || ""} ${selectedContact.lastName || ""}`.trim(), title: selectedContact.job_title || "" }
          : null,
        previous: isFollowUp && lastEmailEntry
          ? { subject: lastEmailEntry.subject, body: "", sentAt: lastEmailEntry.sentAt }
          : null,
        currentDraft: emailBody,
        currentSubject: emailSubject,
      }).unwrap();

      const items = Array.isArray(res.subjects) && res.subjects.length > 0
        ? res.subjects
        : res.subject
          ? [{ angle: "Suggested", subject: res.subject }]
          : [];

      setSubjectOptionsState({ jobUrl: jobReferenceUrl, items });
      if (items[0]?.subject) {
        manualSubjectEditedRef.current = true;
        setEmailSubject(items[0].subject);
      }
      toast.success(
        res.source === "template"
          ? `Generated ${items.length} structured subject options.`
          : `Generated ${items.length} AI subject options.`
      );
    } catch (err) {
      toast.error((err as { data?: { error?: string } })?.data?.error || "Failed to generate subject lines.");
    } finally {
      setWritingKind(null);
    }
  };

  const subjectOptions = subjectOptionsState.jobUrl === jobReferenceUrl ? subjectOptionsState.items : [];
  const trimmedSubject = emailSubject.trim();
  const subjectWordCount = trimmedSubject ? trimmedSubject.split(/\s+/).length : 0;
  const bareRoleTitle = (result.job?.Title || "").trim().toLowerCase();
  const isWeakBareSubject =
    !!trimmedSubject &&
    ((bareRoleTitle !== "" && trimmedSubject.toLowerCase() === bareRoleTitle) ||
      trimmedSubject.length < 20);
  const isSubjectTooLong = trimmedSubject.length > 72;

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
      const res = await authorizedStreamPost("/jd-automation/prompt", {
        context: emailBody,
        prompt: refinePrompt.trim(),
        channel: "email"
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
    <div className="space-y-4">
      {/* Recruiter Outreach Pipeline Selector */}
      <div className="bg-[var(--surface)] border border-[var(--border-hairline)] rounded-xl p-5 space-y-3.5 shadow-sm">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <h3 className="text-sm font-semibold text-white flex items-center gap-1.5">
            <Building2 className="text-slate-300" size={16} />
            Recruiter outreach pipeline
          </h3>
          {originalJdUrl && (
            <a
              href={originalJdUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] text-slate-300 hover:text-white text-xs font-medium transition-colors"
              title="Open original job posting in a new tab"
            >
              <ExternalLink size={12} className="text-slate-400" />
              Original JD
            </a>
          )}
        </div>

        <div className="space-y-2">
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
                const ext = result.extractedEmail?.trim().toLowerCase();
                if (ext) {
                  setToEmails((prev) => (prev.includes(ext) ? prev : [...prev, ext]));
                }
                setActiveTab("email");
              }}
              className={`p-3 rounded-lg border transition-colors cursor-pointer flex items-center justify-between ${result.extractedEmail && toEmails.includes(result.extractedEmail.trim().toLowerCase())
                  ? "bg-white/[0.08] border-white/[0.14]"
                  : "bg-black/20 border-white/[0.06] hover:border-white/[0.1]"
                }`}
            >
              <div className="flex items-center gap-2.5">
                <div className="w-7 h-7 rounded-md bg-white/[0.04] flex items-center justify-center border border-white/[0.08] text-slate-300">
                  <Mail size={13} />
                </div>
                <div>
                  <div className="text-xs font-medium text-white">Extracted email contact</div>
                  <div className="text-[10px] text-slate-400 font-mono mt-0.5">{result.extractedEmail}</div>
                </div>
              </div>
              <div className="flex items-center gap-2">
                {result.extractedEmail && toEmails.includes(result.extractedEmail.trim().toLowerCase()) && (
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded-md bg-blue-500/10 border border-blue-500/30 text-blue-300">
                    In To
                  </span>
                )}
                <span className="text-[10px] font-mono text-slate-400 uppercase font-medium">Extracted email</span>
              </div>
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
              className={`p-3 rounded-lg border transition-colors cursor-pointer flex items-center justify-between ${phoneTo === result.extractedPhone
                  ? "bg-white/[0.08] border-white/[0.14]"
                  : "bg-black/20 border-white/[0.06] hover:border-white/[0.1]"
                }`}
            >
              <div className="flex items-center gap-2.5">
                <div className="w-7 h-7 rounded-md bg-white/[0.04] flex items-center justify-center border border-white/[0.08] text-slate-300">
                  <Phone size={13} />
                </div>
                <div>
                  <div className="text-xs font-medium text-white">Extracted WhatsApp contact</div>
                  <div className="text-[10px] text-slate-400 font-mono mt-0.5">{result.extractedPhone}</div>
                </div>
              </div>
              <span className="text-[10px] font-mono text-emerald-400 uppercase font-medium">Direct WhatsApp</span>
            </div>
          )}

          {result.matchedContacts && result.matchedContacts.length > 0 ? (
            result.matchedContacts.map((contact, i) => {
              const email = (contact.proEmail || contact.linkedinEmail || "").trim().toLowerCase();
              const phoneNum = contact.proPhone || contact.phone || "";
              const isSelected = (selectedContact?.proEmail === contact.proEmail && contact.proEmail) ||
                (selectedContact?.proPhone === contact.proPhone && contact.proPhone);
              const inTo = Boolean(email && toEmails.includes(email));
              const inCc = Boolean(email && ccEmails.includes(email));
              const inBcc = Boolean(email && bccEmails.includes(email));

              return (
                <div
                  key={i}
                  onClick={() => {
                    setSelectedContact(contact);
                    if (email) {
                      setToEmails((prev) => (prev.includes(email) ? prev : [...prev, email]));
                    }
                    if (phoneNum) setPhoneTo(phoneNum);
                  }}
                  className={`p-3 rounded-lg border transition-colors cursor-pointer flex items-center justify-between ${isSelected || inTo
                      ? "bg-white/[0.08] border-white/[0.14]"
                      : "bg-black/20 border-white/[0.06] hover:border-white/[0.1]"
                    }`}
                >
                  <div className="flex items-center gap-2.5">
                    <div className="w-7 h-7 rounded-md bg-white/[0.04] border border-white/[0.08] flex items-center justify-center font-mono text-xs text-slate-300">
                      {contact.firstName ? contact.firstName[0] : "H"}
                      {contact.lastName ? contact.lastName[0] : "R"}
                    </div>
                    <div>
                      <div className="text-xs font-medium text-white">
                        {contact.firstName} {contact.lastName}
                      </div>
                      {email && <div className="text-[10px] text-slate-400 font-mono mt-0.5">{email}</div>}
                      {phoneNum && <div className="text-[10px] text-slate-400 font-mono mt-0.5">tel: {phoneNum}</div>}
                      <div className="text-[10px] text-slate-500 mt-0.5">{contact.job_title || "HR Recruiter"}</div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    {email && (
                      <div className="flex items-center gap-1 mr-1" onClick={(e) => e.stopPropagation()}>
                        <button
                          type="button"
                          onClick={() => {
                            setToEmails((prev) =>
                              prev.includes(email) ? prev.filter((x) => x !== email) : [...prev, email]
                            );
                          }}
                          className={`text-[10px] font-mono px-1.5 py-0.5 rounded border transition-colors ${inTo
                              ? "bg-blue-600/30 text-blue-300 border-blue-500/50"
                              : "bg-white/[0.04] text-slate-400 hover:text-white border-white/[0.08]"
                            }`}
                          title={inTo ? "Remove from To" : "Add to To"}
                        >
                          {inTo ? "✓ To" : "+ To"}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setCcEmails((prev) =>
                              prev.includes(email) ? prev.filter((x) => x !== email) : [...prev, email]
                            );
                          }}
                          className={`text-[10px] font-mono px-1.5 py-0.5 rounded border transition-colors ${inCc
                              ? "bg-amber-600/30 text-amber-300 border-amber-500/50"
                              : "bg-white/[0.04] text-slate-400 hover:text-white border-white/[0.08]"
                            }`}
                          title={inCc ? "Remove from CC" : "Add to CC"}
                        >
                          {inCc ? "✓ CC" : "+ CC"}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setBccEmails((prev) =>
                              prev.includes(email) ? prev.filter((x) => x !== email) : [...prev, email]
                            );
                          }}
                          className={`text-[10px] font-mono px-1.5 py-0.5 rounded border transition-colors ${inBcc
                              ? "bg-purple-600/30 text-purple-300 border-purple-500/50"
                              : "bg-white/[0.04] text-slate-400 hover:text-white border-white/[0.08]"
                            }`}
                          title={inBcc ? "Remove from BCC" : "Add to BCC"}
                        >
                          {inBcc ? "✓ BCC" : "+ BCC"}
                        </button>
                      </div>
                    )}
                    {contact.linkedinUrl && (
                      <a
                        href={contact.linkedinUrl}
                        target="_blank"
                        rel="noreferrer"
                        onClick={(e) => e.stopPropagation()}
                        className="text-slate-500 hover:text-slate-300"
                      >
                        <ExternalLink size={13} />
                      </a>
                    )}
                    <span className="text-[10px] font-mono px-2 py-0.5 rounded-md bg-white/[0.04] border border-white/[0.08] text-slate-300">
                      Verified
                    </span>
                  </div>
                </div>
              );
            })
          ) : (
            !result.extractedEmail && !result.extractedPhone && (
              <div className="bg-black/20 p-3 rounded-lg border border-white/[0.06] text-center text-xs text-slate-500">
                No database HR matching contacts found for {result.job?.Company || "Company"}.
              </div>
            )
          )}
        </div>
      </div>

      {/* Outreach Editor Suite Card */}
      <div className="bg-[var(--surface)] border border-[var(--border-hairline)] rounded-xl p-5 space-y-4 shadow-sm">

        {/* Channel Switcher Tabs */}
        <div className="flex items-center justify-between border-b border-white/[0.06] pb-3">
          <div className="flex gap-1.5">
            <button
              type="button"
              onClick={() => setActiveTab("email")}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${activeTab === "email"
                  ? "bg-white/[0.08] text-white border border-white/[0.1]"
                  : "text-slate-400 hover:text-slate-200 border border-transparent"
                }`}
            >
              <Mail size={13} />
              Email outreach
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("whatsapp")}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${activeTab === "whatsapp"
                  ? "bg-white/[0.08] text-white border border-white/[0.1]"
                  : "text-slate-400 hover:text-slate-200 border border-transparent"
                }`}
            >
              <Phone size={13} />
              WhatsApp direct
              {result.extractedPhone && (
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400"></span>
              )}
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("linkedin")}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${activeTab === "linkedin"
                  ? "bg-white/[0.08] text-white border border-white/[0.1]"
                  : "text-slate-400 hover:text-slate-200 border border-transparent"
                }`}
            >
              <LinkedinIcon className="w-3.5 h-3.5" />
              LinkedIn outreach
              {selectedContact?.linkedinUrl && (
                <span className="w-1.5 h-1.5 rounded-full bg-blue-400"></span>
              )}
            </button>
          </div>

          <span className="text-[10px] font-mono text-slate-500 hidden sm:inline">CV attachment supported</span>
        </div>

        {/* TAB 1: EMAIL OUTREACH EDITOR */}
        {activeTab === "email" && (
          <div className="space-y-3.5">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <MultiEmailInput
                label="Recipient email"
                emails={toEmails}
                onChange={setToEmails}
                placeholder="hr@company.com"
                disabled={sendingEmail}
                suggestedContacts={suggestedContacts}
              />
              <MultiEmailInput
                label="CC"
                optional
                emails={ccEmails}
                onChange={setCcEmails}
                placeholder="cc@company.com"
                disabled={sendingEmail}
                suggestedContacts={suggestedContacts}
              />
              <MultiEmailInput
                label="BCC"
                optional
                emails={bccEmails}
                onChange={setBccEmails}
                placeholder="bcc@company.com"
                disabled={sendingEmail}
                suggestedContacts={suggestedContacts}
              />
            </div>

            <div className="space-y-3">
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <label className="text-xs font-medium text-slate-300">Subject line</label>
                      {trimmedSubject && (
                        <span
                          className={`text-[11px] font-mono tabular-nums ${isSubjectTooLong || isWeakBareSubject ? "text-amber-400" : "text-slate-500"
                            }`}
                        >
                          {trimmedSubject.length} chars · {subjectWordCount}w
                          {isWeakBareSubject
                            ? " · Add stack or outcome hook"
                            : isSubjectTooLong
                              ? " · May trim on mobile"
                              : ""}
                        </span>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={handleGenerateSubjects}
                      disabled={writingMessage}
                      className="text-xs font-medium text-blue-400 hover:text-blue-300 disabled:opacity-50 flex items-center gap-1 transition-colors cursor-pointer"
                      title="Generate 4 recruiter-focused subject lines using job, resume, and pitch context"
                    >
                      {writingMessage && writingKind === "subjects" ? (
                        <Loader2 className="w-3 h-3 animate-spin" />
                      ) : (
                        <Sparkles size={11} />
                      )}
                      {writingMessage && writingKind === "subjects" ? "Generating subjects..." : "Generate subjects"}
                    </button>
                  </div>
                  <input
                    type="text"
                    value={emailSubject}
                    onChange={(e) => {
                      manualSubjectEditedRef.current = true;
                      setEmailSubject(e.target.value);
                    }}
                    placeholder="Role + specific hook, metric, or stack fit (4-9 words)"
                    className="w-full bg-black/30 border border-white/[0.08] hover:border-white/[0.14] focus:border-white/20 focus:ring-1 focus:ring-white/20 rounded-lg px-3 py-2 text-xs font-mono text-white placeholder-slate-500 outline-none transition-colors"
                  />
                  {subjectOptions.length > 0 && (
                    <div className="bg-black/20 border border-white/[0.06] rounded-lg p-2.5 space-y-1.5">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-medium text-slate-400">
                          Pick a subject angle
                        </span>
                        <button
                          type="button"
                          onClick={() => setSubjectOptionsState({ jobUrl: "", items: [] })}
                          className="text-slate-500 hover:text-slate-300 p-0.5 cursor-pointer"
                          aria-label="Hide subject suggestions"
                        >
                          <X size={12} />
                        </button>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                        {subjectOptions.map((opt, idx) => {
                          const isActive = opt.subject === emailSubject;
                          return (
                            <button
                              key={`${opt.angle}-${idx}`}
                              type="button"
                              onClick={() => {
                                manualSubjectEditedRef.current = true;
                                setEmailSubject(opt.subject);
                              }}
                              className={`text-left px-2.5 py-2 rounded-lg border transition-colors cursor-pointer flex items-start gap-2 ${isActive
                                  ? "bg-blue-500/15 border-blue-500/40 text-white"
                                  : "bg-black/25 border-white/[0.07] text-slate-300 hover:border-white/[0.15] hover:text-white"
                                }`}
                            >
                              <span className="shrink-0 mt-0.5 px-1.5 py-0.5 rounded bg-white/[0.06] font-mono text-[10px] text-slate-300">
                                {opt.angle}
                              </span>
                              <span className="text-xs leading-snug break-words">{opt.subject}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>

                <div className="space-y-1">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-medium text-slate-300">Email content</label>
                    <button
                      type="button"
                      onClick={() => handleNewVariant("email")}
                      disabled={writingMessage}
                      className="text-xs font-medium text-slate-400 hover:text-white disabled:opacity-50 flex items-center gap-1 transition-colors cursor-pointer"
                    >
                      {writingMessage && writingKind === "email" ? <Loader2 className="w-3 h-3 animate-spin" /> : <RefreshCw size={11} />}
                      New variant
                    </button>
                    {isEmailEnriching && (
                      <span className="text-[10px] font-mono text-slate-400 flex items-center gap-1">
                        Drafting tailored pitch...
                      </span>
                    )}
                  </div>

                  {isEmailEnriching ? (
                    <div className="w-full bg-black/20 border border-white/[0.06] rounded-lg p-4 space-y-2.5">
                      <div className="h-3 bg-white/[0.08] rounded w-1/4"></div>
                      <div className="space-y-1.5 py-1">
                        <div className="h-2.5 bg-white/[0.04] rounded w-full"></div>
                        <div className="h-2.5 bg-white/[0.04] rounded w-11/12"></div>
                        <div className="h-2.5 bg-white/[0.04] rounded w-4/5"></div>
                      </div>
                    </div>
                  ) : (
                    <textarea
                      rows={12}
                      value={emailBody}
                      onChange={(e) => setEmailBody(e.target.value)}
                      placeholder="Drafting tailored outreach email..."
                      className="w-full bg-black/30 border border-white/[0.08] hover:border-white/[0.14] focus:border-white/20 focus:ring-1 focus:ring-white/20 rounded-lg p-3 text-xs text-white placeholder-slate-500 outline-none transition-colors resize-y font-sans leading-relaxed"
                    />
                  )}
                </div>

                {/* Refine email body input */}
                <div className="bg-black/20 border border-white/[0.06] rounded-lg p-3.5 space-y-2.5">
                  <div className="flex items-center gap-1.5 text-xs font-medium text-slate-300">
                    <MessageSquare className="w-3.5 h-3.5 text-slate-400" />
                    <span>Refine email draft</span>
                  </div>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={refinePrompt}
                      onChange={(e) => setRefinePrompt(e.target.value)}
                      placeholder="Refinement instructions (e.g. 'shorten to 3 sentences', 'highlight AWS experience')"
                      disabled={refining}
                      className="flex-1 bg-black/40 border border-white/[0.08] hover:border-white/[0.14] focus:border-white/20 rounded-lg px-3 py-1.5 text-xs text-white placeholder-slate-500 outline-none transition-colors disabled:opacity-50"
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
                      className="bg-white/[0.06] hover:bg-white/[0.1] disabled:bg-white/[0.02] text-slate-200 border border-white/[0.08] font-medium px-3.5 py-1.5 rounded-lg text-xs flex items-center gap-1.5 transition-colors disabled:opacity-40"
                    >
                      {refining ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : null}
                      Refine
                    </button>
                  </div>
                  {refineStatus && (
                    <div className="flex items-center gap-2 text-[11px] font-mono text-slate-400 bg-black/30 p-2 rounded border border-white/[0.04]">
                      {refining ? (
                        <Loader2 className="w-3 h-3 text-blue-400 animate-spin" />
                      ) : (
                        <CheckCircle2 className="w-3 h-3 text-emerald-400" />
                      )}
                      <span>{refineStatus}</span>
                    </div>
                  )}
                </div>

                {/* Resume attachment selector */}
                <div className="bg-black/20 border border-white/[0.06] rounded-lg p-3.5 space-y-2.5">
                  <div className="flex items-center gap-1.5 text-xs font-medium text-slate-300">
                    <FileText className="w-3.5 h-3.5 text-slate-400" />
                    <span>Resume attachment</span>
                  </div>

                  {isFollowUp && (
                    <div className="text-[11px] text-slate-300 bg-black/30 border border-white/[0.06] rounded px-2.5 py-1.5">
                      <span className="font-mono text-slate-500 uppercase text-[10px] mr-1.5">Last used resume:</span>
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

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <button
                      type="button"
                      onClick={() => setResumeMode("current")}
                      className={`text-left p-3 rounded-lg border transition-colors ${resumeMode === "current"
                          ? "bg-white/[0.08] border-white/[0.14]"
                          : "bg-black/20 border-white/[0.06] hover:border-white/[0.1]"
                        }`}
                    >
                      <div className="text-xs font-medium text-white">Current resume</div>
                      <div className="text-[10px] text-slate-400 mt-0.5">
                        Uploaded default resume attached
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => setResumeMode("tailored")}
                      className={`text-left p-3 rounded-lg border transition-colors ${resumeMode === "tailored"
                          ? "bg-white/[0.08] border-white/[0.14]"
                          : "bg-black/20 border-white/[0.06] hover:border-white/[0.1]"
                        }`}
                    >
                      <div className="text-xs font-medium text-white">Tailored for JD</div>
                      <div className="text-[10px] text-slate-400 mt-0.5">
                        AI rewrites highlights for this role
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => setResumeMode("none")}
                      className={`text-left p-3 rounded-lg border transition-colors ${resumeMode === "none"
                          ? "bg-white/[0.08] border-white/[0.14]"
                          : "bg-black/20 border-white/[0.06] hover:border-white/[0.1]"
                        }`}
                    >
                      <div className="text-xs font-medium text-white">No attachment</div>
                      <div className="text-[10px] text-slate-400 mt-0.5">
                        Send pitch without resume file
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
                            className="bg-blue-600 hover:bg-blue-500 disabled:bg-white/[0.04] disabled:text-slate-500 text-white font-medium px-3.5 py-1.5 rounded-lg text-xs flex items-center gap-1.5 transition-colors disabled:pointer-events-none"
                          >
                            {isGeneratingTailoredResume ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : null}
                            Generate tailored resume
                          </button>
                          {isGeneratingTailoredResume && (
                            <div className="flex items-center gap-2 text-[11px] font-mono text-slate-400 bg-black/30 p-2 rounded border border-white/[0.06]">
                              <Loader2 className="w-3 h-3 text-blue-400 animate-spin" />
                              <span>Generating tailored resume...</span>
                            </div>
                          )}
                          {tailoredResumeError && (
                            <div className="flex items-center gap-2 text-[11px] text-rose-400 bg-rose-950/20 p-2 rounded border border-rose-900/40">
                              <AlertCircle className="w-3 h-3" />
                              <span>{tailoredResumeError}</span>
                            </div>
                          )}
                        </div>
                      ) : (
                        <div className="space-y-2">
                          <div className="flex items-center gap-3 bg-black/30 border border-white/[0.06] rounded-lg p-2.5">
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
                                className="w-10 h-14 object-cover rounded border border-white/[0.08] bg-black"
                              />
                            </a>
                            <div className="min-w-0 flex-1">
                              <div className="text-xs font-medium text-white truncate">{tailoredResume.filename}</div>
                              <div className="text-[10px] text-slate-400 font-mono mt-0.5">
                                {new Date(tailoredResume.createdAt).toLocaleString()}
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => handleGenerateTailoredResume(true)}
                              disabled={isGeneratingTailoredResume}
                              className="shrink-0 bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] text-slate-300 px-2.5 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5 transition-colors disabled:opacity-50"
                            >
                              {isGeneratingTailoredResume ? (
                                <Loader2 className="w-3 h-3 animate-spin" />
                              ) : (
                                <RefreshCw size={11} className="text-slate-400" />
                              )}
                              Regenerate
                            </button>
                          </div>

                          {tailoredResume.reused && (
                            <div className="bg-black/30 border border-white/[0.06] rounded-lg p-2.5 space-y-1.5 text-xs">
                              <div className="text-slate-300 flex items-center gap-1.5 text-[11px]">
                                <span>
                                  Reused from {tailoredResume.reusedFrom?.jobTitle || "a similar role"} at {tailoredResume.reusedFrom?.company || "another company"}
                                  {typeof tailoredResume.similarity === "number"
                                    ? ` (${Math.round(tailoredResume.similarity * 100)}% match)`
                                    : ""}
                                </span>
                              </div>
                              <button
                                type="button"
                                onClick={() => handleGenerateTailoredResume(true)}
                                disabled={isGeneratingTailoredResume}
                                className="bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] text-slate-300 px-2.5 py-1 rounded text-[11px] font-medium flex items-center gap-1.5 transition-colors disabled:opacity-50"
                              >
                                Generate fresh version
                              </button>
                            </div>
                          )}
                        </div>
                      )}
                      {tailoredResumeError && tailoredResume && (
                        <div className="flex items-center gap-2 mt-2 text-[11px] text-rose-400 bg-rose-950/20 p-2 rounded border border-rose-900/40">
                          <AlertCircle className="w-3 h-3" />
                          <span>{tailoredResumeError}</span>
                        </div>
                      )}
                    </div>
                  )}
                </div>

                <div className="flex justify-end pt-1">
                  <button
                    type="button"
                    onClick={handleSendEmail}
                    disabled={sendingEmail}
                    className="bg-blue-600 hover:bg-blue-500 text-white font-medium px-4 py-2 rounded-lg flex items-center gap-2 transition-colors disabled:opacity-50 text-xs"
                  >
                    {sendingEmail ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send size={13} />}
                    {isFollowUp
                      ? "Send follow-up email"
                      : `Send outreach email${toEmails.length > 1 ? ` (${toEmails.length} recipients)` : ""}`}
                  </button>
                </div>
              </div>
            </div>
        )}

            {/* TAB 2: WHATSAPP DIRECT PITCH EDITOR */}
            {activeTab === "whatsapp" && (
              <div className="space-y-3.5">
                <div className="space-y-1">
                  <label className="text-xs font-medium text-slate-300">Recipient phone / WhatsApp number</label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={phoneTo}
                      onChange={(e) => setPhoneTo(e.target.value)}
                      placeholder="+919876543210"
                      className="flex-1 bg-black/30 border border-white/[0.08] hover:border-white/[0.14] focus:border-white/20 focus:ring-1 focus:ring-white/20 rounded-lg px-3 py-2 text-xs font-mono text-white placeholder:text-slate-500 outline-none transition-colors"
                    />
                    {phoneTo && (
                      <a
                        href={`tel:${phoneTo}`}
                        className="bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] text-slate-300 px-3 py-2 rounded-lg text-xs font-medium flex items-center gap-1.5 transition-colors"
                        title="Direct phone call"
                      >
                        <PhoneCall size={13} className="text-emerald-400" />
                        <span className="hidden sm:inline">Call</span>
                      </a>
                    )}
                  </div>
                </div>

                <div className="space-y-1">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-medium text-slate-300">WhatsApp message body</label>
                    <button
                      type="button"
                      onClick={() => handleNewVariant("whatsapp")}
                      disabled={writingMessage}
                      className="text-xs font-medium text-slate-400 hover:text-white disabled:opacity-50 flex items-center gap-1 transition-colors cursor-pointer"
                    >
                      {writingMessage && writingKind === "whatsapp" ? <Loader2 className="w-3 h-3 animate-spin" /> : <RefreshCw size={11} />}
                      New variant
                    </button>
                    {isWhatsappEnriching && (
                      <span className="text-[10px] font-mono text-slate-400 flex items-center gap-1">
                        Drafting WhatsApp message...
                      </span>
                    )}
                  </div>

                  {isWhatsappEnriching ? (
                    <div className="w-full bg-black/20 border border-white/[0.06] rounded-lg p-4 space-y-2">
                      <div className="h-3 bg-white/[0.08] rounded w-1/3"></div>
                      <div className="h-2.5 bg-white/[0.04] rounded w-full"></div>
                      <div className="h-2.5 bg-white/[0.04] rounded w-10/12"></div>
                    </div>
                  ) : (
                    <textarea
                      rows={8}
                      value={whatsappBody}
                      onChange={(e) => setWhatsappBody(e.target.value)}
                      placeholder="Type or customize your WhatsApp pitch..."
                      className="w-full bg-black/30 border border-white/[0.08] hover:border-white/[0.14] focus:border-white/20 focus:ring-1 focus:ring-white/20 rounded-lg p-3 text-xs text-white placeholder-slate-500 outline-none transition-colors resize-y font-sans leading-relaxed"
                    />
                  )}
                </div>

                <div className="flex flex-col sm:flex-row items-center justify-between gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      if (!whatsappBody) return;
                      navigator.clipboard.writeText(whatsappBody);
                      toast.success("WhatsApp pitch copied to clipboard!");
                    }}
                    className="w-full sm:w-auto bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] text-slate-300 px-3.5 py-2 rounded-lg text-xs font-medium flex items-center justify-center gap-1.5 transition-colors"
                  >
                    <Copy size={13} className="text-slate-400" />
                    Copy pitch text
                  </button>

                  <button
                    type="button"
                    onClick={handleLaunchWhatsApp}
                    disabled={launchingWhatsApp || !phoneTo.trim()}
                    className="w-full sm:w-auto bg-emerald-600 hover:bg-emerald-500 text-white font-medium px-4 py-2 rounded-lg flex items-center justify-center gap-2 transition-colors disabled:opacity-50 text-xs"
                  >
                    {launchingWhatsApp ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <MessageSquare size={13} />}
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
