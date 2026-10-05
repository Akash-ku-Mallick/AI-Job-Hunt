"use client";

import { useState, useEffect, useRef } from "react";
import Link from "next/link";
import {
  Upload,
  Play,
  Download,
  Database,
  Search,
  Briefcase,
  UserCheck,
  ExternalLink,
  Mail,
  Building2,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
  Sparkles,
  Send,
  X,
  Paperclip,
  FileText,
  Tag,
  UserPlus,
  ShieldAlert,
  Trash2,
  ThumbsUp,
  ThumbsDown,
  Flag,
  Plus,
  ShieldCheck,
  Users,
  Check,
  Layers
} from "lucide-react";
import { toast } from "react-hot-toast";

import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell
} from "@/components/ui/table";
import { Pagination } from "@/components/Pagination";
import DarkSelect from "@/components/ui/DarkSelect";

const EMAIL_CATEGORY_OPTIONS = [
  { value: "work", label: "Work / Corporate Email" },
  { value: "personal", label: "Personal Mailbox" },
  { value: "linkedin", label: "LinkedIn Direct Mail" },
  { value: "other", label: "Other / Alternate" },
];
import {
  useGetHrContactsQuery,
  useGetRelationsQuery,
  useUploadHrPipelineMutation,
  useUnlinkHrContactMutation,
  useSubmitEmailFeedbackMutation,
  useAddHrEmailMutation,
} from "@/lib/store/api/hrContactsApi";
import { useGetEmailConfigQuery, useSendOutreachEmailMutation } from "@/lib/store/api/emailConfigApi";
import { useDeleteJobMutation } from "@/lib/store/api/jobsApi";
import { useBlacklistJobCompanyMutation, useManualAddContactMutation } from "@/lib/store/api/outreachApi";

// Treat literal "None"/"null"/"undefined" strings (sometimes stringified by
// the Python scraper) the same as a genuinely missing value.
const EMPTY_STRING_VALUES = new Set(["none", "null", "undefined", "n/a", ""]);
function isEmptyDisplayValue(value: unknown): boolean {
  if (value === null || value === undefined) return true;
  if (typeof value !== "string") return false;
  return EMPTY_STRING_VALUES.has(value.trim().toLowerCase());
}

export default function HRPipelinePage() {
  const [file, setFile] = useState<File | null>(null);
  const [loading, setLoading] = useState(false);
  const [activeTab, setActiveTab] = useState<"contacts" | "relations">("contacts");
  const [searchTerm, setSearchTerm] = useState("");
  const [statusMessage, setStatusMessage] = useState("");
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Pagination States
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);

  // RTK Query Hooks
  const { data: contactsData, isFetching: isFetchingContacts } = useGetHrContactsQuery({
    page: currentPage,
    limit: pageSize,
    search: searchTerm,
  });
  const { data: relationsData } = useGetRelationsQuery();
  const { data: emailConfigData } = useGetEmailConfigQuery();

  const [uploadHrPipeline] = useUploadHrPipelineMutation();
  const [sendOutreachEmail] = useSendOutreachEmailMutation();
  const [deleteJob] = useDeleteJobMutation();
  const [blacklistCompany] = useBlacklistJobCompanyMutation();
  const [unlinkRecruiter] = useUnlinkHrContactMutation();
  const [manualAddContact] = useManualAddContactMutation();
  const [submitEmailFeedback] = useSubmitEmailFeedbackMutation();
  const [addHrEmail] = useAddHrEmailMutation();

  const contacts = contactsData?.contacts || [];
  const relations = relationsData?.relations || [];
  const dbConnected = !!contactsData?.dbConnected;
  const totalContacts = contactsData?.pagination?.total || 0;
  const totalPages = contactsData?.pagination?.totalPages || 1;
  const globalStats = contactsData?.stats || { totalProspects: 0, enrichedCompanies: 0 };
  const emailTemplate = emailConfigData?.template || null;

  // Email Preview Modal States
  const [emailModalOpen, setEmailModalOpen] = useState(false);
  const [modalContact, setModalContact] = useState<any>(null);
  const [modalJob, setModalJob] = useState<any>(null);
  const [modalRecipientEmail, setModalRecipientEmail] = useState("");
  const [modalSubject, setModalSubject] = useState("");
  const [modalBody, setModalBody] = useState("");
  const [sendingEmail, setSendingEmail] = useState(false);
  const [emailResult, setEmailResult] = useState<{ success: boolean; message: string } | null>(null);

  // Manual Recruiter Add Modal States
  const [addRecruiterModalOpen, setAddRecruiterModalOpen] = useState(false);
  const [targetJobForRecruiter, setTargetJobForRecruiter] = useState<any>(null);
  const [newRecruiterLinkedinUrl, setNewRecruiterLinkedinUrl] = useState("");
  const [newRecruiterEmail, setNewRecruiterEmail] = useState("");
  const [isScrapingRecruiter, setIsScrapingRecruiter] = useState(false);

  // Add Additional Email Modal States
  const [addEmailModalOpen, setAddEmailModalOpen] = useState(false);
  const [targetContactForEmail, setTargetContactForEmail] = useState<any>(null);
  const [newAdditionalEmail, setNewAdditionalEmail] = useState("");
  const [newAdditionalEmailType, setNewAdditionalEmailType] = useState<"work" | "personal" | "linkedin" | "other">("work");
  const [isAddingEmail, setIsAddingEmail] = useState(false);

  // Report Bounce / Validity Feedback Modal States
  const [bounceModalOpen, setBounceModalOpen] = useState(false);
  const [bouncePayload, setBouncePayload] = useState<{ contactId: string; email: string; contactName: string; company: string } | null>(null);
  const [bounceReason, setBounceReason] = useState<"BOUNCED" | "WRONG_PERSON">("BOUNCED");
  const [bounceComment, setBounceComment] = useState("");
  const [isSubmittingBounce, setIsSubmittingBounce] = useState(false);

  // Custom Confirmation Modal States
  const [confirmModalOpen, setConfirmModalOpen] = useState(false);
  const [confirmModalTitle, setConfirmModalTitle] = useState("");
  const [confirmModalMessage, setConfirmModalMessage] = useState("");
  const [confirmModalType, setConfirmModalType] = useState<"danger" | "warning" | "info">("info");
  const [confirmAction, setConfirmAction] = useState<{
    type: "delete_job" | "blacklist_company" | "unlink_recruiter" | null;
    payload: any;
  }>({ type: null, payload: null });

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      setFile(e.target.files[0]);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      setFile(e.dataTransfer.files[0]);
    }
  };

  const runPipeline = async () => {
    setLoading(true);
    setStatusMessage("Running HR extraction, domain resolution & email permutation pipeline...");
    try {
      const formData = new FormData();
      if (file) {
        formData.append("file", file);
      }

      const res = await uploadHrPipeline(formData).unwrap();
      if (res.success) {
        setStatusMessage("Pipeline executed successfully!");
      } else {
        setStatusMessage(`Pipeline failed: ${(res as any).error || "Unknown error"}`);
      }
    } catch (err: any) {
      setStatusMessage(`Error: ${err?.data?.error || err.message || "Failed to execute pipeline"}`);
    } finally {
      setLoading(false);
    }
  };

  const handleExportCSV = () => {
    if (contacts.length === 0) return;
    const headers = Object.keys(contacts[0]).filter(k => k !== "_id" && k !== "normalized_company");
    const csvRows = [
      headers.join(","),
      ...contacts.map((row: any) =>
        headers.map(field => {
          const val = (row as Record<string, any>)[field] || "";
          return `"${String(val).replace(/"/g, '""')}"`;
        }).join(",")
      )
    ];

    const blob = new Blob([csvRows.join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.setAttribute("download", "Reformed_HR_Prospects.csv");
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleDeleteJob = (jobId: string, refUrl: string, company: string) => {
    setConfirmModalTitle("Delete Job Listing");
    setConfirmModalMessage(`Are you sure you want to remove the job posting for '${company}' from your pipeline?`);
    setConfirmModalType("danger");
    setConfirmAction({
      type: "delete_job",
      payload: { jobId, refUrl, company }
    });
    setConfirmModalOpen(true);
  };

  const handleBlacklistCompany = (companyName: string) => {
    if (!companyName) return;
    setConfirmModalTitle("Blacklist Company");
    setConfirmModalMessage(`Warning: Blacklisting '${companyName}' will permanently prevent all future scraping runs from capturing jobs at this company, and will delete all its active jobs. Proceed?`);
    setConfirmModalType("danger");
    setConfirmAction({
      type: "blacklist_company",
      payload: { companyName }
    });
    setConfirmModalOpen(true);
  };

  const handleUnlinkRecruiter = (contactId: string, jobId: string, refUrl: string, name: string) => {
    setConfirmModalTitle("Unlink Recruiter");
    setConfirmModalMessage(`Are you sure you want to remove the match for recruiter '${name}' from this job?`);
    setConfirmModalType("warning");
    setConfirmAction({
      type: "unlink_recruiter",
      payload: { contactId, jobId, refUrl, name }
    });
    setConfirmModalOpen(true);
  };

  const handleConfirmSubmit = async () => {
    setConfirmModalOpen(false);
    const { type, payload } = confirmAction;
    if (!type || !payload) return;

    if (type === "delete_job") {
      const { jobId, refUrl } = payload;
      try {
        const res = await deleteJob({ id: jobId, refUrl }).unwrap();
        if (res.success) {
          toast.success("Job removed successfully!");
        } else {
          toast.error("Failed to remove job: " + (res.message || "Unknown error"));
        }
      } catch (err: any) {
        toast.error(err?.data?.error || "Network error removing job");
      }
    } else if (type === "blacklist_company") {
      const { companyName } = payload;
      try {
        const res = await blacklistCompany({ companyName }).unwrap();
        if (res.success) {
          toast.success(`'${companyName}' blacklisted successfully!`);
        } else {
          toast.error("Failed to blacklist company");
        }
      } catch (err: any) {
        toast.error(err?.data?.error || "Network error blacklisting company");
      }
    } else if (type === "unlink_recruiter") {
      const { contactId } = payload;
      try {
        const res = await unlinkRecruiter({ contactId }).unwrap();
        if (res.success) {
          toast.success("Recruiter unlinked successfully!");
        } else {
          toast.error("Failed to unlink recruiter: " + (res.message || "Unknown error"));
        }
      } catch (err: any) {
        toast.error(err?.data?.error || "Network error unlinking recruiter");
      }
    }

    setConfirmAction({ type: null, payload: null });
  };

  const openAddRecruiterModal = (job: any) => {
    setTargetJobForRecruiter(job);
    setNewRecruiterLinkedinUrl("");
    setNewRecruiterEmail("");
    setAddRecruiterModalOpen(true);
  };

  const handleAddRecruiterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newRecruiterLinkedinUrl) {
      toast.error("LinkedIn URL is required!");
      return;
    }

    setIsScrapingRecruiter(true);
    const companyName = targetJobForRecruiter?.Company || "";

    try {
      const res = await manualAddContact({
        companyName,
        linkedinUrl: newRecruiterLinkedinUrl,
        email: newRecruiterEmail
      }).unwrap();

      if (res.success) {
        if ((res as any).warning) {
          toast.success("Recruiter added with default placeholders (Scrape failed: " + (res as any).warning + ")");
        } else {
          toast.success("Recruiter added and details scraped successfully!");
        }
        setAddRecruiterModalOpen(false);
      } else {
        toast.error("Failed to add recruiter");
      }
    } catch (err: any) {
      toast.error(err?.data?.error || "Network error adding recruiter");
    } finally {
      setIsScrapingRecruiter(false);
    }
  };

  function sanitizeCompanyName(name: string): string {
    if (!name) return '';
    let clean = name.trim();
    // Strip off noise phrases starting with keywords like "with experience", "specializing in", etc.
    clean = clean.split(/\s+(?:with|specializing|specialist|experienced|hiring|focusing|having|expert|talent|operations)\s+/i)[0];
    clean = clean.split(/\s*[\-\|\:\;]\s*/)[0];
    clean = clean.replace(/\b(Hiring|Recruitment|Gurugram|Delhi|India|Haryana|Noida|Bengaluru|Bangalore|Mumbai)\b.*/gi, '').trim();
    clean = clean.replace(/[\.\s\:\,\-]+$/, '').trim();
    if (clean.length > 50) {
      clean = clean.substring(0, 50).trim();
    }
    return clean;
  }

  function sanitizeJobTitle(title: string): string {
    if (!title) return 'Full Stack Web Developer';
    let clean = title.trim();
    clean = clean.replace(/^\d+\+?\s*years?\s*(?:of)?\s*(?:experience\s*)?(?:in|with)?\s*/i, '');
    clean = clean.split(/\s+(?:with|specializing|at|for|in)\s+/i)[0];
    clean = clean.split(/\s*[\-\|\:\;]\s*/)[0];
    clean = clean.replace(/[\.\s\:\,\-]+$/, '').trim();
    if (!clean || clean.length > 50) {
      clean = clean.substring(0, 50).trim();
    }
    return clean || 'Full Stack Web Developer';
  }

  function getEmailBadgeConfig(
    status?: string,
    confidence?: number,
    isCatchAll?: boolean,
    bounceReports?: number,
    emailLabel?: string
  ) {
    if (status === 'admin_approved') {
      return {
        label: `Admin Approved (${confidence || 95}%)`,
        classes: 'bg-emerald-950/80 text-emerald-300 border-emerald-800'
      };
    }
    if (status === 'pending_admin_review') {
      return {
        label: `⚠️ Under Review (${bounceReports || 2} reports)`,
        classes: 'bg-rose-950/90 text-rose-300 border-rose-800 animate-pulse font-bold'
      };
    }
    if (status === 'pending_validation') {
      return {
        label: `User Provided (${confidence || 65}%)`,
        classes: 'bg-amber-950/80 text-amber-300 border-amber-800'
      };
    }
    if (status === 'user_reported_invalid' || status === 'undeliverable') {
      return {
        label: `Flagged Bounced (${confidence || 0}%)`,
        classes: 'bg-red-950/80 text-red-300 border-red-800'
      };
    }
    if (isCatchAll || status === 'catch_all') {
      return {
        label: `Catch-All (${confidence || 75}%)`,
        classes: 'bg-amber-950/80 text-amber-300 border-amber-800'
      };
    }
    if (status === 'deliverable') {
      return {
        label: `SMTP Verified${confidence ? ` (${confidence}%)` : ''}`,
        classes: 'bg-emerald-950/80 text-emerald-300 border-emerald-800'
      };
    }
    if (emailLabel === 'verified') {
      return {
        label: 'Verified',
        classes: 'bg-emerald-950/80 text-emerald-300 border-emerald-800'
      };
    }
    if (emailLabel === 'likely') {
      return {
        label: 'Likely (not verified)',
        classes: 'bg-sky-950/80 text-sky-300 border-sky-800'
      };
    }
    if (emailLabel === 'unverifiable') {
      return {
        label: "Can't be verified",
        classes: 'bg-amber-950/80 text-amber-300 border-amber-800'
      };
    }
    if (emailLabel === 'invalid') {
      return {
        label: 'Invalid',
        classes: 'bg-red-950/80 text-red-300 border-red-800'
      };
    }
    return {
      label: emailLabel === 'untested' ? 'Not checked yet' : `Predicted${confidence ? ` (${confidence}%)` : ''}`,
      classes: 'bg-slate-800 text-slate-300 border-slate-700'
    };
  }

  const openEmailModal = (contact: any, job?: any, emailOverride?: string) => {
    setModalContact(contact);
    setModalJob(job || null);
    
    // Choose primary or override email
    let chosenEmail = emailOverride || "";
    if (!chosenEmail) {
      if (Array.isArray(contact.emails) && contact.emails.length > 0) {
        const primary = contact.emails.find((e: any) => e.isPrimary) || contact.emails[0];
        chosenEmail = primary.email;
      } else {
        chosenEmail = contact.proEmail || contact.linkedinEmail || "";
      }
    }
    setModalRecipientEmail(chosenEmail);

    const firstName = contact.firstName ? contact.firstName.trim() : "there";
    const rawCompany = job?.Company || contact.company_name || "";
    const company = sanitizeCompanyName(rawCompany) || "your organization";
    const rawTitle = job?.Title || contact.job_title || "Full Stack Web Developer";
    const title = sanitizeJobTitle(rawTitle);

    const jobRoleSentence = job?.Title ? `, specifically regarding the ${job.Title} role` : "";

    // Load template from config or fallback to original default template
    const tplSubject = emailTemplate?.subject || "Application & Outreach for {title} - Akash Kumar Mallick";
    const tplBody = emailTemplate?.body || `Hi {firstName},

I hope this message finds you well.

I am reaching out regarding career opportunities at {company}{jobRoleSentence}.

With strong experience in Full Stack Web Development (React, Next.js, Node.js, Python, & AI-assisted applications), I specialize in building robust, performant web platforms.

I have attached my resume for your review. I would welcome the opportunity to briefly connect and share how my technical background aligns with your hiring goals at {company}.

Looking forward to speaking with you!

Best regards,
Akash Kumar Mallick
Full Stack Developer & AI Engineer
Email: akashkumarmallick.webdev@gmail.com`;

    // Dynamic variable replacements
    const replaceAll = (text: string) => {
      return text
        .replace(/{firstName}/g, firstName)
        .replace(/{company}/g, company)
        .replace(/{title}/g, title)
        .replace(/{jobRoleSentence}/g, jobRoleSentence);
    };

    const initialSubject = replaceAll(tplSubject);
    const initialBody = replaceAll(tplBody);

    setModalSubject(initialSubject);
    setModalBody(initialBody);
    setEmailResult(null);
    setEmailModalOpen(true);
  };

  const handleQuickFeedback = async (contactId: string, email: string, status: 'VALID' | 'BOUNCED' | 'WRONG_PERSON', comment?: string) => {
    try {
      const res = await submitEmailFeedback({ contactId, email, status, comment }).unwrap();
      if (res.success) {
        toast.success(res.message);
      } else {
        toast.error("Failed to submit feedback");
      }
    } catch (err: any) {
      toast.error(err?.data?.error || "Error recording email feedback");
    }
  };

  const openAddEmailModal = (contact: any) => {
    setTargetContactForEmail(contact);
    setNewAdditionalEmail("");
    setNewAdditionalEmailType("work");
    setAddEmailModalOpen(true);
  };

  const handleAddEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetContactForEmail || !newAdditionalEmail.trim()) return;

    setIsAddingEmail(true);
    try {
      const res = await addHrEmail({
        contactId: targetContactForEmail._id,
        email: newAdditionalEmail.trim(),
        type: newAdditionalEmailType
      }).unwrap();

      if (res.success) {
        toast.success(res.message);
        setAddEmailModalOpen(false);
      } else {
        toast.error("Failed to add email: " + (res.message || "Unknown error"));
      }
    } catch (err: any) {
      toast.error(err?.data?.error || "Error adding email");
    } finally {
      setIsAddingEmail(false);
    }
  };

  const openReportBounceModal = (contactId: string, email: string, contactName: string, company: string) => {
    setBouncePayload({ contactId, email, contactName, company });
    setBounceReason("BOUNCED");
    setBounceComment("");
    setBounceModalOpen(true);
  };

  const handleConfirmBounceSubmit = async () => {
    if (!bouncePayload) return;
    setIsSubmittingBounce(true);
    try {
      const res = await submitEmailFeedback({
        contactId: bouncePayload.contactId,
        email: bouncePayload.email,
        status: bounceReason,
        comment: bounceComment.trim()
      }).unwrap();

      if (res.success) {
        toast.success(res.message);
        setBounceModalOpen(false);
      } else {
        toast.error("Failed to report bounce");
      }
    } catch (err: any) {
      toast.error(err?.data?.error || "Error submitting bounce report");
    } finally {
      setIsSubmittingBounce(false);
    }
  };

  const handleSendEmail = async () => {
    const targetEmail = modalRecipientEmail.trim() || modalContact?.proEmail || modalContact?.linkedinEmail;
    if (!targetEmail) return;

    setSendingEmail(true);
    setEmailResult(null);

    const folderName = modalJob?.Company ? `${modalJob.Company.replace(/[^a-zA-Z0-9]/g, '_')}_${(modalJob.Title || '').replace(/[^a-zA-Z0-9]/g, '_')}` : "";

    try {
      const res = await sendOutreachEmail({
        contactEmail: targetEmail,
        subject: modalSubject,
        emailBody: modalBody,
        jobTitle: modalJob?.Title || modalContact.job_title || "Developer",
        company: modalContact.company_name || modalJob?.Company || "Company",
        folderName
      }).unwrap();

      if (res.success) {
        setEmailResult({
          success: true,
          message: `Email successfully sent to ${targetEmail}! (Message ID: ${res.messageId || 'OK'})`
        });
      } else {
        setEmailResult({
          success: false,
          message: "Failed to send email. Please check Email Configuration in dashboard settings."
        });
      }
    } catch (err: any) {
      setEmailResult({
        success: false,
        message: err?.data?.error || err.message || "Network error while sending email."
      });
    } finally {
      setSendingEmail(false);
    }
  };

  const filteredContacts = contacts.filter((c) => {
    const s = searchTerm.toLowerCase();
    return (
      (c.firstName && c.firstName.toLowerCase().includes(s)) ||
      (c.lastName && c.lastName.toLowerCase().includes(s)) ||
      (c.company_name && c.company_name.toLowerCase().includes(s)) ||
      (c.job_title && c.job_title.toLowerCase().includes(s)) ||
      (c.proEmail && c.proEmail.toLowerCase().includes(s))
    );
  });

  const enrichedCount = contacts.filter(c => c.company_name || c.proEmail).length;
  const matchedJobsCount = relations.filter(r => r.matchedCount > 0).length;

  return (
    <div className="min-h-screen bg-slate-900 text-slate-100 p-6">
      <div className="max-w-7xl mx-auto space-y-6">

        {/* Top Header */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-800 pb-6">
          <div>
            <h1 className="text-3xl font-bold tracking-tight text-white flex items-center gap-3">
              <Sparkles className="text-indigo-400 w-8 h-8" />
              HR Email & Company Enrichment Hub
            </h1>
            <p className="text-slate-400 mt-1 text-sm">
              Process raw HR CSV exports (e.g. Gurugram.csv), extract company metadata, generate emails, & relate with scraped jobs in MongoDB.
            </p>
          </div>

          <div className="flex items-center gap-3">
            <Link
              href="/hr-pipeline/blocked-source"
              className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full text-xs font-bold bg-slate-850 hover:bg-slate-800 text-rose-450 border border-rose-950/80 hover:border-rose-900/80 active:scale-95 transition-all cursor-pointer shadow-sm shadow-rose-950/20"
            >
              <ShieldAlert size={14} />
              Manage Blacklist
            </Link>
            <span className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-full text-xs font-semibold ${dbConnected
                ? "bg-emerald-950/80 text-emerald-400 border border-emerald-800"
                : "bg-amber-950/80 text-amber-400 border border-amber-800"
              }`}>
              <Database size={14} />
              {dbConnected ? "MongoDB Connected (job_hunt_db)" : "MongoDB Disconnected (Fallback Mode)"}
            </span>
          </div>
        </div>

        {/* Stats Grid */}
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          <div className="bg-slate-800/60 border border-slate-700/60 rounded-xl p-4 flex items-center justify-between">
            <div>
              <p className="text-xs font-medium text-slate-400 uppercase tracking-wider">Total HR Prospects</p>
              <h3 className="text-2xl font-bold text-white mt-1">{globalStats.totalProspects || totalContacts || contacts.length}</h3>
            </div>
            <div className="w-10 h-10 bg-indigo-500/10 rounded-lg flex items-center justify-center text-indigo-400">
              <UserCheck size={20} />
            </div>
          </div>

          <div className="bg-slate-800/60 border border-slate-700/60 rounded-xl p-4 flex items-center justify-between">
            <div>
              <p className="text-xs font-medium text-slate-400 uppercase tracking-wider">Enriched Companies</p>
              <h3 className="text-2xl font-bold text-emerald-400 mt-1">{globalStats.enrichedCompanies || enrichedCount}</h3>
            </div>
            <div className="w-10 h-10 bg-emerald-500/10 rounded-lg flex items-center justify-center text-emerald-400">
              <Building2 size={20} />
            </div>
          </div>

          <div className="bg-slate-800/60 border border-slate-700/60 rounded-xl p-4 flex items-center justify-between">
            <div>
              <p className="text-xs font-medium text-slate-400 uppercase tracking-wider">Jobs with HR Matches</p>
              <h3 className="text-2xl font-bold text-blue-400 mt-1">{matchedJobsCount}</h3>
            </div>
            <div className="w-10 h-10 bg-blue-500/10 rounded-lg flex items-center justify-center text-blue-400">
              <Briefcase size={20} />
            </div>
          </div>

          <div className="bg-slate-800/60 border border-slate-700/60 rounded-xl p-4 flex items-center justify-between">
            <div>
              <p className="text-xs font-medium text-slate-400 uppercase tracking-wider">Scraped Job Relations</p>
              <h3 className="text-2xl font-bold text-purple-400 mt-1">{relations.length}</h3>
            </div>
            <div className="w-10 h-10 bg-purple-500/10 rounded-lg flex items-center justify-center text-purple-400">
              <Database size={20} />
            </div>
          </div>
        </div>

        {/* Pipeline Control Box */}
        <div className="bg-slate-800/40 border border-slate-700/70 rounded-2xl p-6 backdrop-blur-sm">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-center">

            {/* CSV File Upload Dropzone */}
            <div
              onDragOver={(e) => e.preventDefault()}
              onDrop={handleDrop}
              onClick={() => fileInputRef.current?.click()}
              className="border-2 border-dashed border-slate-600 hover:border-indigo-500/80 transition-colors rounded-xl p-6 flex flex-col items-center justify-center text-center cursor-pointer bg-slate-900/40 hover:bg-slate-900/80"
            >
              <input
                type="file"
                ref={fileInputRef}
                onChange={handleFileChange}
                accept=".csv"
                className="hidden"
              />
              <Upload className="w-8 h-8 text-indigo-400 mb-2" />
              <p className="text-sm font-semibold text-white">
                {file ? file.name : "Drop your HR CSV file here (e.g. Gurugram.csv)"}
              </p>
              <p className="text-xs text-slate-400 mt-1">
                {file ? `${(file.size / 1024).toFixed(1)} KB selected` : "or click to browse local files"}
              </p>
            </div>

            {/* Pipeline Action Buttons */}
            <div className="flex flex-col gap-3 lg:col-span-2">
              <div className="flex flex-wrap items-center gap-3">
                <button
                  onClick={runPipeline}
                  disabled={loading}
                  className="flex-1 min-w-[200px] flex items-center justify-center gap-2 bg-gradient-to-r from-indigo-600 to-blue-600 hover:from-indigo-500 hover:to-blue-500 text-white px-5 py-3 rounded-xl font-medium shadow-lg shadow-indigo-600/20 transition-all disabled:opacity-50"
                >
                  {loading ? <RefreshCw className="animate-spin w-5 h-5" /> : <Play className="w-5 h-5 fill-current" />}
                  {loading ? "Processing Pipeline..." : "Run Enrichment & Sync Pipeline"}
                </button>

                <button
                  onClick={handleExportCSV}
                  disabled={contacts.length === 0}
                  className="flex items-center gap-2 bg-slate-700 hover:bg-slate-600 text-white px-5 py-3 rounded-xl font-medium transition-colors disabled:opacity-50"
                >
                  <Download size={18} />
                  Export Reformed CSV
                </button>
              </div>

              {statusMessage && (
                <div className={`p-3 rounded-lg text-xs font-mono flex items-center gap-2 ${statusMessage.includes("Error") || statusMessage.includes("failed")
                    ? "bg-red-950/60 text-red-300 border border-red-800"
                    : "bg-indigo-950/60 text-indigo-300 border border-indigo-800"
                  }`}>
                  {statusMessage.includes("Error") ? <AlertCircle size={14} /> : <CheckCircle2 size={14} />}
                  {statusMessage}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Tab Navigation & Search */}
        <div className="flex flex-col md:flex-row items-center justify-between gap-4 border-b border-slate-800 pb-3">
          <div className="flex gap-2 bg-slate-800/80 p-1.5 rounded-xl border border-slate-700/60">
            <button
              onClick={() => setActiveTab("contacts")}
              className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-all ${activeTab === "contacts"
                  ? "bg-indigo-600 text-white shadow"
                  : "text-slate-400 hover:text-white"
                }`}
            >
              <UserCheck size={16} />
              Enriched HR Prospects ({totalContacts || contacts.length})
            </button>
            <button
              onClick={() => setActiveTab("relations")}
              className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-all ${activeTab === "relations"
                  ? "bg-indigo-600 text-white shadow"
                  : "text-slate-400 hover:text-white"
                }`}
            >
              <Briefcase size={16} />
              Scraped Jobs ↔ HR Relations ({relations.length})
            </button>
          </div>

          <div className="relative w-full md:w-80">
            <Search className="absolute left-3 top-2.5 text-slate-400 w-4 h-4" />
            <input
              type="text"
              placeholder="Search by name, company, email..."
              value={searchTerm}
              onChange={(e) => {
                setSearchTerm(e.target.value);
                setCurrentPage(1);
              }}
              className="w-full bg-slate-800 border border-slate-700/80 rounded-xl pl-9 pr-4 py-2 text-sm text-white focus:outline-none focus:border-indigo-500"
            />
          </div>
        </div>

        {/* Content Views */}
        {activeTab === "contacts" ? (
          <div className="space-y-4">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-[180px]">Name</TableHead>
                  <TableHead className="w-[200px]">Company Name</TableHead>
                  <TableHead className="w-[200px]">Company Website</TableHead>
                  <TableHead className="w-[240px]">Pro / LinkedIn Email</TableHead>
                  <TableHead>Job Title / Occupation</TableHead>
                  <TableHead className="text-right w-[160px]">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {contacts.map((c, i) => (
                  <TableRow key={c._id || i}>
                    <TableCell className="font-medium text-white">
                      {c.firstName} {c.lastName}
                    </TableCell>
                    <TableCell>
                      {!isEmptyDisplayValue(c.company_name) ? (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-indigo-950/80 text-indigo-300 border border-indigo-800/80 text-xs font-semibold">
                          <Building2 size={12} />
                          {c.company_name}
                        </span>
                      ) : (
                        <span className="text-slate-500 italic">Not set</span>
                      )}
                    </TableCell>
                    <TableCell>
                      {!isEmptyDisplayValue(c.company_website) ? (
                        <a
                          href={c.company_website!.startsWith("http") ? c.company_website! : `https://${c.company_website}`}
                          target="_blank"
                          rel="noreferrer"
                          className="text-indigo-400 hover:underline inline-flex items-center gap-1 text-xs font-mono"
                        >
                          {c.company_website!.replace(/^https?:\/\//, '')}
                          <ExternalLink size={12} />
                        </a>
                      ) : (
                        <span className="text-slate-500 italic">Not set</span>
                      )}
                    </TableCell>
                    <TableCell>
                      {c.emails && c.emails.length > 0 ? (
                        <div className="flex flex-col gap-1.5">
                          {c.emails.map((em: any, emIdx: number) => {
                            const badge = getEmailBadgeConfig(em.validationStatus, em.emailConfidence, em.isCatchAll, em.bounceReports, em.emailLabel);
                            const feedbackKey = (em.email || '').toLowerCase().replace(/\./g, '_');
                            const myVote = c.myEmailFeedback?.[feedbackKey];

                            return (
                              <div key={emIdx} className="flex flex-col gap-1 p-1.5 rounded-lg bg-slate-950/40 border border-slate-800/80">
                                <div className="flex items-center justify-between gap-2">
                                  <span className="inline-flex items-center gap-1 text-emerald-400 text-xs font-mono font-semibold truncate max-w-[190px]">
                                    <Mail size={11} className="shrink-0 text-slate-400" />
                                    {em.email}
                                  </span>

                                  {/* Quick Feedback Buttons */}
                                  <div className="flex items-center gap-1 shrink-0">
                                    <button
                                      type="button"
                                      onClick={() => handleQuickFeedback(c._id, em.email, 'VALID')}
                                      className={`p-1 rounded transition-all cursor-pointer ${
                                        myVote === 'VALID'
                                          ? 'bg-emerald-600 text-white'
                                          : 'hover:bg-slate-800 text-slate-400 hover:text-emerald-400'
                                      }`}
                                      title="Confirm email is valid"
                                    >
                                      <ThumbsUp size={11} />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => openReportBounceModal(c._id, em.email, `${c.firstName} ${c.lastName}`, c.company_name || '')}
                                      className={`p-1 rounded transition-all cursor-pointer ${
                                        myVote === 'BOUNCED'
                                          ? 'bg-rose-600 text-white'
                                          : 'hover:bg-slate-800 text-slate-400 hover:text-rose-400'
                                      }`}
                                      title="Report as bounced / invalid"
                                    >
                                      <Flag size={11} />
                                    </button>
                                  </div>
                                </div>

                                <div className="flex items-center gap-1 flex-wrap">
                                  <span className={`text-[9px] w-fit px-1.5 py-0.5 rounded font-mono font-bold border ${badge.classes}`}>
                                    {badge.label}
                                  </span>
                                  {em.source === 'USER_PROVIDED' && (
                                    <span className="text-[9px] px-1 py-0.2 rounded bg-indigo-950/60 text-indigo-300 border border-indigo-800 font-mono">
                                      USER
                                    </span>
                                  )}
                                  {em.validVotes > 0 && (
                                    <span className="text-[9px] text-emerald-400 font-mono inline-flex items-center gap-0.5" title={`${em.validVotes} users confirmed valid`}>
                                      👍 {em.validVotes}
                                    </span>
                                  )}
                                  {em.bounceReports > 0 && (
                                    <span className="text-[9px] text-rose-400 font-mono inline-flex items-center gap-0.5" title={`${em.bounceReports} bounce reports`}>
                                      ⚠️ {em.bounceReports}
                                    </span>
                                  )}
                                </div>
                              </div>
                            );
                          })}

                          <button
                            type="button"
                            onClick={() => openAddEmailModal(c)}
                            className="text-[10px] text-indigo-400 hover:text-indigo-300 font-semibold inline-flex items-center gap-1 w-fit mt-0.5 cursor-pointer"
                          >
                            <Plus size={10} />
                            Add another email
                          </button>
                        </div>
                      ) : c.proEmail || c.linkedinEmail ? (
                        <div className="flex flex-col gap-1">
                          <span className="inline-flex items-center gap-1 text-emerald-400 text-xs font-mono font-semibold">
                            <Mail size={12} />
                            {c.proEmail || c.linkedinEmail}
                          </span>
                          <button
                            type="button"
                            onClick={() => openAddEmailModal(c)}
                            className="text-[10px] text-indigo-400 hover:text-indigo-300 font-semibold inline-flex items-center gap-1 w-fit mt-0.5 cursor-pointer"
                          >
                            <Plus size={10} />
                            Add email
                          </button>
                        </div>
                      ) : (
                        <div className="flex flex-col gap-1">
                          <span className="text-slate-500 italic text-xs">None</span>
                          <button
                            type="button"
                            onClick={() => openAddEmailModal(c)}
                            className="text-[10px] text-indigo-400 hover:text-indigo-300 font-semibold inline-flex items-center gap-1 w-fit cursor-pointer"
                          >
                            <Plus size={10} />
                            Add email
                          </button>
                        </div>
                      )}
                      {c.contributedBy?.userEmail && (
                        <span className="text-[9px] text-slate-500 mt-1 block">
                          Contributed by @{c.contributedBy.userEmail.split('@')[0]}
                        </span>
                      )}
                    </TableCell>
                    <TableCell className="max-w-xs truncate text-slate-300 text-xs" title={!isEmptyDisplayValue(c.job_title) ? c.job_title : (!isEmptyDisplayValue(c.occupation) ? c.occupation : undefined)}>
                      {!isEmptyDisplayValue(c.job_title) ? c.job_title : (!isEmptyDisplayValue(c.occupation) ? c.occupation : "N/A")}
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex items-center justify-end gap-2">
                        {c.emailSent === "Yes" ? (
                          <span className="text-[10px] bg-emerald-950 text-emerald-300 border border-emerald-800 px-2 py-0.5 rounded-full font-semibold inline-flex items-center gap-1 min-w-30">
                            <CheckCircle2 size={10} />
                            Sent {c.lastEmailSentDate ? `(${c.lastEmailSentDate})` : ''}
                          </span>
                        ) : (
                          c.linkedinUrl && (
                            <a
                              href={c.linkedinUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="text-blue-400 hover:underline inline-flex items-center gap-1 text-xs"
                            >
                              LinkedIn
                              <ExternalLink size={10} />
                            </a>
                          )
                        )}
                        {(c.proEmail || c.linkedinEmail) && (
                          <button
                            onClick={() => openEmailModal(c)}
                            className={`text-xs px-2.5 py-1 rounded-lg font-medium inline-flex items-center gap-1 shadow-sm transition-all ${c.emailSent === "Yes"
                                ? "bg-slate-700 hover:bg-slate-600 text-slate-200"
                                : "bg-emerald-600 hover:bg-emerald-500 text-white"
                              }`}
                          >
                            <Mail size={12} />
                            {c.emailSent === "Yes" ? "Resend" : "Email HR"}
                          </button>
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
                {contacts.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={6} className="h-24 text-center text-slate-400">
                      No HR contacts found. Drop a CSV file above and click "Run Enrichment & Sync Pipeline".
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>

            {/* Pagination Component */}
            <Pagination
              currentPage={currentPage}
              totalPages={totalPages}
              totalItems={totalContacts}
              pageSize={pageSize}
              onPageChange={(page) => setCurrentPage(page)}
              onPageSizeChange={(newSize) => {
                setPageSize(newSize);
                setCurrentPage(1);
              }}
            />
          </div>
        ) : (
          <div className="space-y-4">
            {relations.map((rel, idx) => (
              <div key={idx} className="bg-slate-800/40 border border-slate-700/70 rounded-xl p-5 backdrop-blur-sm">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-700/60 pb-4">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold uppercase tracking-wider text-indigo-400">Scraped Job</span>

                      {/* Dynamic Job Status Tags */}
                      {rel.hrContacts && rel.hrContacts.some((h: any) => h.emailSent === "Yes") ? (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-emerald-950 text-emerald-300 border border-emerald-800 inline-flex items-center gap-1">
                          <Tag size={9} />
                          OUTREACH_SENT
                        </span>
                      ) : rel.matchedCount > 0 ? (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-indigo-950 text-indigo-300 border border-indigo-800 inline-flex items-center gap-1">
                          <Tag size={9} />
                          HR_MATCHED
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-amber-950 text-amber-300 border border-amber-800 inline-flex items-center gap-1">
                          <Tag size={9} />
                          PENDING_OUTREACH
                        </span>
                      )}

                      <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-blue-950 text-blue-300 border border-blue-800 inline-flex items-center gap-1">
                        <Tag size={9} />
                        INDEED_ACTIVE
                      </span>
                    </div>

                    <h3 className="text-lg font-bold text-white mt-1">{rel.job?.Title || "Untitled Role"}</h3>
                    <p className="text-sm text-slate-300 flex items-center gap-2 mt-1">
                      <Building2 size={14} className="text-slate-400" />
                      {rel.job?.Company || "Unknown Company"}
                      <span className="text-slate-500">•</span>
                      <span className="text-slate-400">{rel.job?.Location || "N/A"}</span>
                    </p>
                  </div>

                  <div className="flex items-center gap-3">
                    <span className={`px-3 py-1 rounded-full text-xs font-semibold ${rel.matchedCount > 0
                        ? "bg-emerald-950/85 text-emerald-400 border border-emerald-800/85"
                        : "bg-slate-700/60 text-slate-400 border border-slate-600/80"
                      }`}>
                      {rel.matchedCount} Matching HR Recruiters
                    </span>

                    <button
                      onClick={() => openAddRecruiterModal(rel.job)}
                      className="px-3 py-1.5 rounded-lg bg-emerald-600/20 text-emerald-400 border border-emerald-500/30 hover:bg-emerald-600 hover:text-white text-xs font-semibold inline-flex items-center gap-1 active:scale-95 transition-all shadow-sm cursor-pointer"
                      title="Manually link an HR recruiter profile to this job"
                    >
                      <UserPlus size={12} />
                      Add Recruiter
                    </button>

                    <button
                      onClick={() => handleBlacklistCompany(rel.job?.Company)}
                      className="px-3 py-1.5 rounded-lg bg-rose-950/60 hover:bg-rose-900/80 text-rose-300 border border-rose-800/80 text-xs font-semibold inline-flex items-center gap-1 active:scale-95 transition-all shadow-sm cursor-pointer"
                      title="Blacklist this company from future scraping runs and delete its active jobs"
                    >
                      <ShieldAlert size={12} />
                      Blacklist
                    </button>

                    {rel.job?.ReferenceURL && (
                      <a
                        href={rel.job.ReferenceURL}
                        target="_blank"
                        rel="noreferrer"
                        className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                      >
                        View Job Posting
                        <ExternalLink size={12} />
                      </a>
                    )}

                    <button
                      onClick={() => handleDeleteJob(rel.job?._id, rel.job?.ReferenceURL, rel.job?.Company)}
                      className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-rose-450 border border-slate-700/60 active:scale-95 transition-all cursor-pointer"
                      title="Delete this job from pipeline"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>

                {/* Matched HR Contacts */}
                {rel.hrContacts && rel.hrContacts.length > 0 ? (
                  <div className="mt-4 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                    {rel.hrContacts.map((hr: any, hIdx: number) => (
                      <div key={hIdx} className="bg-slate-900/60 border border-slate-700/60 rounded-lg p-3 flex flex-col justify-between relative group">
                        <button
                          type="button"
                          onClick={() => handleUnlinkRecruiter(hr._id, rel.job?._id, rel.job?.ReferenceURL, `${hr.firstName} ${hr.lastName}`)}
                          className="absolute top-2.5 right-2.5 p-1 rounded hover:bg-slate-800 text-slate-500 hover:text-rose-400 opacity-0 group-hover:opacity-100 transition-all cursor-pointer"
                          title="Unlink this recruiter from this job listing"
                        >
                          <X size={10} />
                        </button>
                        <div>
                          <h4 className="font-semibold text-white text-sm">{hr.firstName} {hr.lastName}</h4>
                          <p className="text-xs text-slate-400 mt-0.5 line-clamp-1">{hr.job_title || hr.occupation || "HR Recruiter"}</p>
                          
                          {/* Emails List for this HR Contact */}
                          {hr.emails && hr.emails.length > 0 ? (
                            <div className="mt-2 space-y-1.5">
                              {hr.emails.map((em: any, emIdx: number) => {
                                const badge = getEmailBadgeConfig(em.validationStatus, em.emailConfidence, em.isCatchAll, em.bounceReports, em.emailLabel);
                                const feedbackKey = (em.email || '').toLowerCase().replace(/\./g, '_');
                                const myVote = hr.myEmailFeedback?.[feedbackKey];

                                return (
                                  <div key={emIdx} className="p-1.5 rounded-lg bg-slate-950/50 border border-slate-800 text-xs">
                                    <div className="flex items-center justify-between gap-1">
                                      <span className="font-mono text-emerald-400 text-[11px] truncate max-w-[150px] font-semibold flex items-center gap-1">
                                        <Mail size={10} className="text-slate-400 shrink-0" />
                                        {em.email}
                                      </span>
                                      <div className="flex items-center gap-0.5 shrink-0">
                                        <button
                                          type="button"
                                          onClick={() => handleQuickFeedback(hr._id, em.email, 'VALID')}
                                          className={`p-0.5 rounded transition-all cursor-pointer ${
                                            myVote === 'VALID' ? 'text-emerald-400 font-bold' : 'text-slate-500 hover:text-emerald-400'
                                          }`}
                                          title="Confirm valid"
                                        >
                                          <ThumbsUp size={10} />
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => openReportBounceModal(hr._id, em.email, `${hr.firstName} ${hr.lastName}`, rel.job?.Company || hr.company_name || '')}
                                          className={`p-0.5 rounded transition-all cursor-pointer ${
                                            myVote === 'BOUNCED' ? 'text-rose-400 font-bold' : 'text-slate-500 hover:text-rose-400'
                                          }`}
                                          title="Report bounce / invalid"
                                        >
                                          <Flag size={10} />
                                        </button>
                                      </div>
                                    </div>

                                    <div className="flex items-center gap-1 mt-1">
                                      <span className={`text-[8px] px-1 py-0.2 rounded font-mono font-semibold border ${badge.classes}`}>
                                        {badge.label}
                                      </span>
                                      {em.validVotes > 0 && (
                                        <span className="text-[8px] text-emerald-400 font-mono">
                                          👍{em.validVotes}
                                        </span>
                                      )}
                                      {em.bounceReports > 0 && (
                                        <span className="text-[8px] text-rose-400 font-mono">
                                          ⚠️{em.bounceReports}
                                        </span>
                                      )}
                                    </div>
                                  </div>
                                );
                              })}
                              
                              <button
                                type="button"
                                onClick={() => openAddEmailModal(hr)}
                                className="text-[10px] text-indigo-400 hover:text-indigo-300 font-semibold inline-flex items-center gap-1 cursor-pointer"
                              >
                                <Plus size={10} />
                                Add email
                              </button>
                            </div>
                          ) : (hr.proEmail || hr.linkedinEmail) ? (
                            <div className="mt-2">
                              <p className="text-xs text-emerald-400 font-mono flex items-center gap-1">
                                <Mail size={12} />
                                {hr.proEmail || hr.linkedinEmail}
                              </p>
                              <button
                                type="button"
                                onClick={() => openAddEmailModal(hr)}
                                className="text-[10px] text-indigo-400 hover:text-indigo-300 font-semibold inline-flex items-center gap-1 mt-1 cursor-pointer"
                              >
                                <Plus size={10} />
                                Add email
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => openAddEmailModal(hr)}
                              className="text-[10px] text-indigo-400 hover:text-indigo-300 font-semibold inline-flex items-center gap-1 mt-2 cursor-pointer"
                            >
                              <Plus size={10} />
                              Add email
                            </button>
                          )}
                        </div>

                        <div className="mt-3 pt-2 border-t border-slate-800 flex items-center justify-between">
                          {hr.linkedinUrl ? (
                            <a
                              href={hr.linkedinUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="text-xs text-blue-400 hover:underline inline-flex items-center gap-1"
                            >
                              LinkedIn Profile
                              <ExternalLink size={10} />
                            </a>
                          ) : <span />}

                          {(hr.proEmail || hr.linkedinEmail) && (
                            <button
                              onClick={() => openEmailModal(hr, rel.job)}
                              className="text-xs bg-emerald-600 hover:bg-emerald-500 text-white px-2.5 py-1 rounded-md font-medium flex items-center gap-1 shadow-sm transition-all"
                            >
                              <Send size={11} />
                              Email HR
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="mt-3 flex items-center justify-between bg-slate-950/20 border border-slate-800/80 rounded-xl p-3.5">
                    <p className="text-xs text-slate-500 italic">
                      No HR recruiters matched yet for this company. Drop an HR CSV or link one manually.
                    </p>
                    <button
                      onClick={() => openAddRecruiterModal(rel.job)}
                      className="text-xs text-indigo-400 hover:text-indigo-300 font-semibold flex items-center gap-1 cursor-pointer"
                    >
                      <UserPlus size={12} />
                      Link a Recruiter
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}

      </div>

      {/* Email Preview & Send Modal */}
      {emailModalOpen && modalContact && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-md animate-fadeIn">
          <div className="bg-slate-900 border border-slate-700/80 rounded-2xl max-w-2xl w-full p-6 shadow-2xl space-y-5 relative text-slate-100">

            {/* Modal Header */}
            <div className="flex items-center justify-between border-b border-slate-800 pb-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-emerald-500/10 text-emerald-400 flex items-center justify-center border border-emerald-500/20">
                  <Mail size={20} />
                </div>
                <div>
                  <h3 className="text-lg font-bold text-white">Outreach Email Preview</h3>
                  <p className="text-xs text-slate-400">
                    Target: <span className="text-indigo-300 font-semibold">{modalContact.firstName} {modalContact.lastName}</span> ({modalContact.company_name || modalJob?.Company || 'Company'})
                  </p>
                </div>
              </div>

              <button
                onClick={() => setEmailModalOpen(false)}
                className="text-slate-400 hover:text-white p-1 rounded-lg hover:bg-slate-800 transition-colors"
              >
                <X size={20} />
              </button>
            </div>

            {/* Modal Form Fields */}
            <div className="space-y-4 text-sm">
              {/* Multi-Email Selection for HR Entity */}
              {modalContact?.emails && modalContact.emails.length > 1 && (
                <div className="space-y-1.5 bg-slate-950/60 p-3 rounded-xl border border-slate-800">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-bold uppercase tracking-wider text-indigo-300 flex items-center gap-1.5">
                      <Layers size={13} />
                      Choose Destination Email ({modalContact.emails.length} Available):
                    </label>
                    <span className="text-[10px] text-slate-500">Click to select recipient</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mt-1.5">
                    {modalContact.emails.map((em: any, emIdx: number) => {
                      const isSelected = modalRecipientEmail.trim().toLowerCase() === (em.email || '').toLowerCase();
                      const badge = getEmailBadgeConfig(em.validationStatus, em.emailConfidence, em.isCatchAll, em.bounceReports, em.emailLabel);
                      return (
                        <button
                          key={emIdx}
                          type="button"
                          onClick={() => setModalRecipientEmail(em.email)}
                          className={`flex flex-col items-start p-2 rounded-xl border text-left transition-all cursor-pointer ${
                            isSelected
                              ? "bg-indigo-950/80 border-indigo-500 shadow-md ring-1 ring-indigo-500/50"
                              : "bg-slate-800/60 border-slate-700/60 hover:border-slate-600 hover:bg-slate-800"
                          }`}
                        >
                          <div className="flex items-center justify-between w-full">
                            <span className="font-mono text-xs font-semibold text-white truncate max-w-[190px]">
                              {em.email}
                            </span>
                            {isSelected && <Check size={13} className="text-indigo-400 shrink-0 ml-1" />}
                          </div>
                          <div className="flex items-center gap-1 mt-1 flex-wrap">
                            <span className={`text-[8px] px-1.5 py-0.5 rounded font-mono font-semibold border ${badge.classes}`}>
                              {badge.label}
                            </span>
                            {em.type && (
                              <span className="text-[8px] px-1 py-0.2 rounded bg-slate-800 text-slate-400 border border-slate-700 uppercase font-mono">
                                {em.type}
                              </span>
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Recipient */}
              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold text-slate-400">To (Recipient Email(s)):</label>
                  <span className="text-[10px] text-slate-500">Editable (comma-separated for multiple)</span>
                </div>
                <div className="flex items-center gap-2 bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 focus-within:border-indigo-500 transition-colors">
                  <span className="font-mono text-emerald-400 text-xs font-bold shrink-0">To:</span>
                  <input
                    type="text"
                    value={modalRecipientEmail}
                    onChange={(e) => setModalRecipientEmail(e.target.value)}
                    placeholder="Enter recipient email(s)..."
                    className="w-full bg-transparent text-emerald-400 font-mono text-xs font-semibold focus:outline-none placeholder:text-slate-600"
                  />
                </div>
              </div>

              {/* Subject */}
              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-400">Subject Line:</label>
                <input
                  type="text"
                  value={modalSubject}
                  onChange={(e) => setModalSubject(e.target.value)}
                  className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3.5 py-2 text-sm text-white focus:outline-none focus:border-indigo-500"
                />
              </div>

              {/* Attachment Preview Badge */}
              <div className="bg-slate-800/80 p-3 rounded-xl border border-slate-700/60 flex items-center justify-between">
                <div className="flex items-center gap-2 text-xs text-slate-300">
                  <Paperclip size={14} className="text-indigo-400" />
                  <span className="font-semibold text-white">Attachment:</span>
                  <span className="font-mono text-indigo-300">
                    {modalJob?.Company ? `${modalJob.Company.replace(/\s+/g, '_')}_Akash_Mallick_CV.pdf` : "Akash_Kumar_Mallick_Resume.pdf"}
                  </span>
                </div>
                <span className="text-[10px] bg-indigo-950 text-indigo-300 border border-indigo-800 px-2 py-0.5 rounded-md font-semibold">
                  Auto-Attached PDF
                </span>
              </div>

              {/* Message Body */}
              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold text-slate-400">Personalized Message Body:</label>
                  <span className="text-[10px] text-slate-500">{modalBody.length} chars</span>
                </div>
                <textarea
                  rows={8}
                  value={modalBody}
                  onChange={(e) => setModalBody(e.target.value)}
                  className="w-full bg-slate-800 border border-slate-700 rounded-xl p-3 text-xs text-slate-200 font-sans focus:outline-none focus:border-indigo-500 leading-relaxed"
                />
              </div>

              {/* Result Banner */}
              {emailResult && (
                <div className={`p-3 rounded-xl text-xs font-medium flex items-center gap-2 ${emailResult.success
                    ? "bg-emerald-950/80 text-emerald-300 border border-emerald-800"
                    : "bg-red-950/80 text-red-300 border border-red-800"
                  }`}>
                  {emailResult.success ? <CheckCircle2 size={16} /> : <AlertCircle size={16} />}
                  {emailResult.message}
                </div>
              )}
            </div>

            {/* Modal Actions */}
            <div className="flex items-center justify-end gap-3 border-t border-slate-800 pt-4">
              <button
                onClick={() => setEmailModalOpen(false)}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-400 hover:text-white bg-slate-800 hover:bg-slate-700 transition-colors"
              >
                Cancel
              </button>

              <button
                onClick={handleSendEmail}
                disabled={sendingEmail}
                className="flex items-center gap-2 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white px-5 py-2.5 rounded-xl text-xs font-semibold shadow-lg shadow-emerald-600/20 transition-all disabled:opacity-50"
              >
                {sendingEmail ? <RefreshCw className="animate-spin w-4 h-4" /> : <Send size={14} />}
                {sendingEmail ? "Sending Email..." : "Send Email Now"}
              </button>
            </div>

          </div>
        </div>
      )}

      {/* Add Recruiter Modal */}
      {addRecruiterModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 animate-in fade-in duration-200">
          <div className="bg-slate-900 border border-slate-800 rounded-3xl w-full max-w-md p-6 shadow-2xl space-y-6 animate-in zoom-in-95 duration-200">

            {/* Modal Header */}
            <div className="flex items-center justify-between border-b border-slate-800 pb-4">
              <div>
                <h3 className="text-base font-bold text-white tracking-wide">Add Recruiter Manually</h3>
                <p className="text-xs text-slate-400">Scrape details and link profile to {targetJobForRecruiter?.Company}</p>
              </div>
              <button
                onClick={() => setAddRecruiterModalOpen(false)}
                disabled={isScrapingRecruiter}
                className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white transition-colors disabled:opacity-50 cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            {/* Modal Form */}
            <form onSubmit={handleAddRecruiterSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-400 mb-1">Company</label>
                <input
                  type="text"
                  value={targetJobForRecruiter?.Company || ""}
                  disabled
                  className="w-full bg-slate-950/60 border border-slate-800 rounded-xl px-4 py-2.5 text-xs text-slate-400 font-sans focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-300 mb-1">
                  LinkedIn Profile URL <span className="text-rose-500">*</span>
                </label>
                <input
                  type="url"
                  required
                  placeholder="https://www.linkedin.com/in/recruiter-profile/"
                  value={newRecruiterLinkedinUrl}
                  onChange={(e) => setNewRecruiterLinkedinUrl(e.target.value)}
                  disabled={isScrapingRecruiter}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-2.5 text-xs text-slate-100 font-sans focus:outline-none focus:border-indigo-500 transition-colors placeholder:text-slate-600"
                />
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-300 mb-1">
                  Email Address <span className="text-slate-500">(Optional)</span>
                </label>
                <input
                  type="email"
                  placeholder="recruiter@company.com"
                  value={newRecruiterEmail}
                  onChange={(e) => setNewRecruiterEmail(e.target.value)}
                  disabled={isScrapingRecruiter}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-2.5 text-xs text-slate-100 font-sans focus:outline-none focus:border-indigo-500 transition-colors placeholder:text-slate-600"
                />
              </div>

              {/* Loader overlay / message when scraping */}
              {isScrapingRecruiter && (
                <div className="bg-slate-950/60 border border-slate-800/80 p-4 rounded-2xl flex items-start gap-3 text-xs text-slate-300 leading-relaxed font-mono">
                  <RefreshCw className="animate-spin text-indigo-400 shrink-0 mt-0.5" size={16} />
                  <div>
                    <span className="text-indigo-400 font-bold">Activating LinkedIn Browser...</span>
                    <p className="text-[10px] text-slate-500 mt-1">
                      Navigating to profile, bypassing safety, and parsing recruiter details. Please wait.
                    </p>
                  </div>
                </div>
              )}

              {/* Modal Actions */}
              <div className="flex items-center justify-end gap-3 border-t border-slate-800 pt-4 mt-6">
                <button
                  type="button"
                  onClick={() => setAddRecruiterModalOpen(false)}
                  disabled={isScrapingRecruiter}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-400 hover:text-white bg-slate-800 hover:bg-slate-700 transition-colors disabled:opacity-50 cursor-pointer"
                >
                  Cancel
                </button>

                <button
                  type="submit"
                  disabled={isScrapingRecruiter}
                  className="flex items-center gap-2 bg-indigo-600 hover:bg-indigo-500 text-white px-5 py-2.5 rounded-xl text-xs font-semibold shadow-lg shadow-indigo-600/20 transition-all disabled:opacity-50 cursor-pointer"
                >
                  {isScrapingRecruiter ? <RefreshCw className="animate-spin w-4 h-4" /> : <UserPlus size={14} />}
                  {isScrapingRecruiter ? "Scraping..." : "Scrape & Add"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Custom Confirmation Modal */}
      {confirmModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 animate-in fade-in duration-200">
          <div className="bg-slate-900 border border-slate-800 rounded-3xl w-full max-w-sm p-6 shadow-2xl space-y-6 animate-in zoom-in-95 duration-200">

            {/* Modal Icon and Header */}
            <div className="flex flex-col items-center text-center space-y-3">
              <div className={`p-3 rounded-full border ${confirmModalType === "danger"
                  ? "bg-rose-950/50 text-rose-400 border-rose-800/60"
                  : confirmModalType === "warning"
                    ? "bg-amber-950/50 text-amber-400 border-amber-800/60"
                    : "bg-indigo-950/50 text-indigo-400 border-indigo-800/60"
                }`}>
                {confirmModalType === "danger" ? (
                  <ShieldAlert size={28} />
                ) : confirmModalType === "warning" ? (
                  <AlertCircle size={28} />
                ) : (
                  <CheckCircle2 size={28} />
                )}
              </div>
              <h3 className="text-lg font-bold text-white tracking-wide">{confirmModalTitle}</h3>
              <p className="text-xs text-slate-400 leading-relaxed font-sans">{confirmModalMessage}</p>
            </div>

            {/* Modal Actions */}
            <div className="flex items-center justify-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => setConfirmModalOpen(false)}
                className="w-full px-4 py-2.5 rounded-xl text-xs font-semibold text-slate-400 hover:text-white bg-slate-800 hover:bg-slate-700 transition-colors cursor-pointer"
              >
                Cancel
              </button>

              <button
                type="button"
                onClick={handleConfirmSubmit}
                className={`w-full px-4 py-2.5 rounded-xl text-xs font-semibold text-white shadow-lg transition-all active:scale-95 cursor-pointer ${confirmModalType === "danger"
                    ? "bg-rose-600 hover:bg-rose-500 shadow-rose-600/20"
                    : confirmModalType === "warning"
                      ? "bg-amber-600 hover:bg-amber-500 shadow-amber-600/20"
                      : "bg-indigo-600 hover:bg-indigo-500 shadow-indigo-600/20"
                  }`}
              >
                Confirm
              </button>
            </div>

          </div>
        </div>
      )}

      {/* Add Additional Email Modal */}
      {addEmailModalOpen && targetContactForEmail && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 animate-in fade-in duration-200">
          <div className="bg-slate-900 border border-slate-800 rounded-3xl w-full max-w-md p-6 shadow-2xl space-y-5 animate-in zoom-in-95 duration-200">
            <div className="flex items-center justify-between border-b border-slate-800 pb-4">
              <div>
                <h3 className="text-base font-bold text-white tracking-wide flex items-center gap-2">
                  <Mail className="text-indigo-400 w-5 h-5" />
                  Add Email to Profile
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Associate another email to {targetContactForEmail.firstName} {targetContactForEmail.lastName} ({targetContactForEmail.company_name})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAddEmailModalOpen(false)}
                disabled={isAddingEmail}
                className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white transition-colors cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            <form onSubmit={handleAddEmailSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-300 mb-1">
                  Email Address <span className="text-rose-500">*</span>
                </label>
                <input
                  type="email"
                  required
                  placeholder="e.g. name@company.com"
                  value={newAdditionalEmail}
                  onChange={(e) => setNewAdditionalEmail(e.target.value)}
                  disabled={isAddingEmail}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-2.5 text-xs text-slate-100 font-mono focus:outline-none focus:border-indigo-500 transition-colors placeholder:text-slate-600"
                />
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-300 mb-1">
                  Email Category / Type
                </label>
                <DarkSelect
                  options={EMAIL_CATEGORY_OPTIONS}
                  value={newAdditionalEmailType}
                  onChange={(val) => setNewAdditionalEmailType(val)}
                  isDisabled={isAddingEmail}
                  accentColor="indigo"
                />
              </div>

              <div className="bg-indigo-950/40 border border-indigo-900/60 rounded-xl p-3 text-[11px] text-indigo-300 leading-relaxed">
                ℹ️ User-provided emails are stored with <span className="font-semibold text-white">Pending Validation</span> status and contributed to the shared pool.
              </div>

              <div className="flex items-center justify-end gap-3 border-t border-slate-800 pt-4 mt-6">
                <button
                  type="button"
                  onClick={() => setAddEmailModalOpen(false)}
                  disabled={isAddingEmail}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-400 hover:text-white bg-slate-800 hover:bg-slate-700 transition-colors cursor-pointer"
                >
                  Cancel
                </button>

                <button
                  type="submit"
                  disabled={isAddingEmail}
                  className="flex items-center gap-2 bg-indigo-600 hover:bg-indigo-500 text-white px-5 py-2.5 rounded-xl text-xs font-semibold shadow-lg shadow-indigo-600/20 transition-all disabled:opacity-50 cursor-pointer"
                >
                  {isAddingEmail ? <RefreshCw className="animate-spin w-4 h-4" /> : <Plus size={14} />}
                  {isAddingEmail ? "Adding..." : "Add to Shared Pool"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Report Bounce / Validity Review Modal */}
      {bounceModalOpen && bouncePayload && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 animate-in fade-in duration-200">
          <div className="bg-slate-900 border border-slate-800 rounded-3xl w-full max-w-md p-6 shadow-2xl space-y-5 animate-in zoom-in-95 duration-200">
            <div className="flex items-center justify-between border-b border-slate-800 pb-4">
              <div>
                <h3 className="text-base font-bold text-white tracking-wide flex items-center gap-2">
                  <Flag className="text-rose-400 w-5 h-5" />
                  Report Email Issue
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Flag issue for <span className="text-white font-mono">{bouncePayload.email}</span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setBounceModalOpen(false)}
                disabled={isSubmittingBounce}
                className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white transition-colors cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            <div className="space-y-4">
              <div className="space-y-2">
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-300">
                  Select Reason
                </label>
                <div className="space-y-2">
                  <label className={`flex items-start gap-3 p-3 rounded-xl border transition-all cursor-pointer ${
                    bounceReason === 'BOUNCED'
                      ? 'bg-rose-950/40 border-rose-600/80 text-white'
                      : 'bg-slate-950/50 border-slate-800 text-slate-400 hover:border-slate-700'
                  }`}>
                    <input
                      type="radio"
                      name="bounce_reason"
                      value="BOUNCED"
                      checked={bounceReason === 'BOUNCED'}
                      onChange={() => setBounceReason('BOUNCED')}
                      className="mt-0.5"
                    />
                    <div className="text-xs">
                      <span className="font-semibold block">Mailbox Bounced (550 User Unknown)</span>
                      <span className="text-[11px] text-slate-400">Email delivery failed or address does not exist.</span>
                    </div>
                  </label>

                  <label className={`flex items-start gap-3 p-3 rounded-xl border transition-all cursor-pointer ${
                    bounceReason === 'WRONG_PERSON'
                      ? 'bg-amber-950/40 border-amber-600/80 text-white'
                      : 'bg-slate-950/50 border-slate-800 text-slate-400 hover:border-slate-700'
                  }`}>
                    <input
                      type="radio"
                      name="bounce_reason"
                      value="WRONG_PERSON"
                      checked={bounceReason === 'WRONG_PERSON'}
                      onChange={() => setBounceReason('WRONG_PERSON')}
                      className="mt-0.5"
                    />
                    <div className="text-xs">
                      <span className="font-semibold block">Wrong Person / No Longer with Company</span>
                      <span className="text-[11px] text-slate-400">Email exists, but the person is no longer hiring or in HR.</span>
                    </div>
                  </label>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-300 mb-1">
                  Additional Notes (Optional)
                </label>
                <textarea
                  rows={2}
                  value={bounceComment}
                  onChange={(e) => setBounceComment(e.target.value)}
                  placeholder="e.g. SMTP server returned 550 No such user here..."
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl p-3 text-xs text-slate-100 font-sans focus:outline-none focus:border-rose-500 placeholder:text-slate-600"
                />
              </div>

              <div className="bg-amber-950/40 border border-amber-900/60 rounded-xl p-3 text-[11px] text-amber-300 leading-relaxed">
                ⚠️ <span className="font-semibold text-white">Deliverability Safeguard:</span> If this email accumulates 2 or more reports, it is automatically escalated to <span className="font-semibold text-white">Pending Admin Review</span> to safeguard outreach domains.
              </div>

              <div className="flex items-center justify-end gap-3 border-t border-slate-800 pt-4 mt-6">
                <button
                  type="button"
                  onClick={() => setBounceModalOpen(false)}
                  disabled={isSubmittingBounce}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-400 hover:text-white bg-slate-800 hover:bg-slate-700 transition-colors cursor-pointer"
                >
                  Cancel
                </button>

                <button
                  type="button"
                  onClick={handleConfirmBounceSubmit}
                  disabled={isSubmittingBounce}
                  className="flex items-center gap-2 bg-rose-600 hover:bg-rose-500 text-white px-5 py-2.5 rounded-xl text-xs font-semibold shadow-lg shadow-rose-600/20 transition-all disabled:opacity-50 cursor-pointer"
                >
                  {isSubmittingBounce ? <RefreshCw className="animate-spin w-4 h-4" /> : <Flag size={14} />}
                  {isSubmittingBounce ? "Submitting..." : "Submit Report"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}
