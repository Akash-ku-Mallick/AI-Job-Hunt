"use client";

import React, { useState, useEffect } from "react";
import { 
  Sparkles, 
  Link2, 
  FileText, 
  ArrowRight, 
  Loader2, 
  CheckCircle2, 
  AlertCircle, 
  Building2, 
  MapPin, 
  Mail, 
  ExternalLink, 
  Send, 
  Check, 
  Calendar,
  Layers,
  ChevronRight,
  Info
} from "lucide-react";
import { toast, Toaster } from "react-hot-toast";

interface Job {
  Title: string;
  Company: string;
  normalized_company: string;
  Location: string;
  ContactEmail: string;
  ReferenceURL: string;
  Description: string;
  Score: number;
  Status: string;
}

interface HRContact {
  firstName?: string;
  lastName?: string;
  company_name?: string;
  job_title?: string;
  proEmail?: string;
  linkedinEmail?: string;
  linkedinUrl?: string;
  tags?: string[];
}

interface EmailDraft {
  subject: string;
  body: string;
}

interface ParseResponse {
  success: boolean;
  error?: string;
  job?: Job;
  cvEvaluated?: boolean;
  score?: number;
  reasoning?: string;
  acceptanceChance?: number;
  prepTopics?: string[];
  matchedContacts?: HRContact[];
  extractedEmail?: string;
  extractedEmailAdded?: boolean;
  emailDraft?: EmailDraft;
}

export default function JDAutomationPage() {
  const [urlInput, setUrlInput] = useState("");
  const [textInput, setTextInput] = useState("");
  const [inputType, setInputType] = useState<"url" | "text">("url");
  const [loading, setLoading] = useState(false);
  const [progressStep, setProgressStep] = useState(0);
  const [progressMsg, setProgressMsg] = useState("");
  
  // Results
  const [result, setResult] = useState<ParseResponse | null>(null);
  
  // Email Customization & Sending
  const [selectedContact, setSelectedContact] = useState<HRContact | null>(null);
  const [emailTo, setEmailTo] = useState("");
  const [emailCc, setEmailCc] = useState("");
  const [emailBcc, setEmailBcc] = useState("");
  const [emailSubject, setEmailSubject] = useState("");
  const [emailBody, setEmailBody] = useState("");
  const [sendingEmail, setSendingEmail] = useState(false);

  // Stepper messages for loading animation
  const steps = [
    "Scraping Job Description page content...",
    "Extracting structured details with Ollama (Llama 3.2)...",
    "Matching company against your database HR contact list...",
    "Evaluating CV match quality & generating cover letter...",
    "Saving job to dashboard database and lists..."
  ];

  useEffect(() => {
    let interval: NodeJS.Timeout;
    if (loading) {
      interval = setInterval(() => {
        setProgressStep((prev) => {
          if (prev < steps.length - 1) {
            setProgressMsg(steps[prev + 1]);
            return prev + 1;
          }
          return prev;
        });
      }, 5000);
    }
    return () => clearInterval(interval);
  }, [loading]);

  const handleAnalyze = async (e: React.FormEvent) => {
    e.preventDefault();
    
    const payload: { url?: string; text?: string } = {};
    if (inputType === "url") {
      if (!urlInput.trim()) {
        toast.error("Please enter a valid JD URL");
        return;
      }
      payload.url = urlInput.trim();
    } else {
      if (!textInput.trim()) {
        toast.error("Please paste the JD text content");
        return;
      }
      payload.text = textInput.trim();
    }

    setLoading(true);
    setProgressStep(0);
    setProgressMsg(steps[0]);
    setResult(null);
    setSelectedContact(null);
    setEmailTo("");
    setEmailCc("");
    setEmailBcc("");

    try {
      const res = await fetch("/api/jd-automation", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });

      const data: ParseResponse = await res.json();

      if (res.ok && data.success) {
        setResult(data);
        toast.success("Job description successfully analyzed and saved!");
        
        // Auto-select email outreach variables
        if (data.emailDraft) {
          setEmailSubject(data.emailDraft.subject);
          setEmailBody(data.emailDraft.body);
        }
        
        // Auto-select first contact if matches exist
        if (data.matchedContacts && data.matchedContacts.length > 0) {
          const firstContact = data.matchedContacts[0];
          setSelectedContact(firstContact);
          setEmailTo(firstContact.proEmail || firstContact.linkedinEmail || "");
          setEmailCc("");
          setEmailBcc("");
        } else if (data.extractedEmail) {
          // If no HR matches but we extracted email, create a pseudo-contact to select
          const pseudoContact = {
            firstName: "HR",
            lastName: "Recruiter",
            company_name: data.job?.Company || "Company",
            proEmail: data.extractedEmail,
            job_title: "Hiring/Recruiting Team"
          };
          setSelectedContact(pseudoContact);
          setEmailTo(data.extractedEmail);
          setEmailCc("");
          setEmailBcc("");
        } else {
          setEmailTo("");
          setEmailCc("");
          setEmailBcc("");
        }
      } else {
        toast.error(data.error || "Failed to analyze job description.");
      }
    } catch (err: any) {
      console.error(err);
      toast.error("An error occurred during parsing.");
    } finally {
      setLoading(false);
    }
  };

  const handleSendEmail = async () => {
    if (!emailTo.trim()) {
      toast.error("Recipient (To) email address is required");
      return;
    }

    setSendingEmail(true);
    try {
      const companyClean = result?.job?.Company || (selectedContact ? selectedContact.company_name : null) || "Company";
      const titleClean = result?.job?.Title || (selectedContact ? selectedContact.job_title : null) || "Role";
      const folderName = `${companyClean.replace(/[^a-zA-Z0-9]/g, '_')}_${titleClean.replace(/[^a-zA-Z0-9]/g, '_')}`;

      const res = await fetch("/api/email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contactEmail: emailTo.trim(),
          cc: emailCc.trim(),
          bcc: emailBcc.trim(),
          subject: emailSubject,
          emailBody,
          jobTitle: titleClean,
          company: companyClean,
          folderName,
          referenceUrl: result?.job?.ReferenceURL || ""
        })
      });

      const data = await res.json();
      if (res.ok && data.success) {
        toast.success(`Outreach email successfully sent to ${emailTo.trim()}!`);
        
        // Update local result status
        if (result && result.job) {
          setResult({
            ...result,
            job: {
              ...result.job,
              Status: "Outreach Sent"
            }
          });
        }
      } else {
        toast.error(data.error || "Failed to send outreach email.");
      }
    } catch (err: any) {
      toast.error("Error sending email: " + err.message);
    } finally {
      setSendingEmail(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 p-4 sm:p-6 lg:p-8 font-sans antialiased bg-[radial-gradient(ellipse_at_top,_var(--tw-gradient-stops))] from-slate-900 via-slate-950 to-slate-950">
      <Toaster position="top-right" reverseOrder={false} />
      <div className="max-w-7xl mx-auto space-y-8">
        
        {/* Page Header */}
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 border-b border-slate-800/60 pb-6">
          <div>
            <div className="flex items-center gap-2.5">
              <div className="p-2 rounded-xl bg-amber-500/10 border border-amber-500/20 text-amber-400">
                <Sparkles className="w-6 h-6" />
              </div>
              <h1 className="text-3xl font-extrabold tracking-tight text-white sm:text-4xl bg-gradient-to-r from-white via-slate-200 to-amber-400 bg-clip-text text-transparent">
                JD to Apply Automation
              </h1>
            </div>
            <p className="mt-2 text-sm sm:text-base text-slate-400 max-w-2xl">
              Submit a job description link or paste text. Our AI will automatically parse the role, score it against your CV, identify HR contacts, and draft custom outreach.
            </p>
          </div>
        </div>

        {/* Input Card Container */}
        <div className="bg-slate-900/40 backdrop-blur-md border border-slate-800/80 rounded-2xl shadow-xl p-6">
          <div className="flex gap-4 border-b border-slate-800/60 pb-4 mb-6">
            <button
              onClick={() => setInputType("url")}
              className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold transition-all ${
                inputType === "url"
                  ? "bg-amber-600/20 text-amber-400 border border-amber-500/30"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              <Link2 size={16} />
              JD Web URL
            </button>
            <button
              onClick={() => setInputType("text")}
              className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold transition-all ${
                inputType === "text"
                  ? "bg-amber-600/20 text-amber-400 border border-amber-500/30"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              <FileText size={16} />
              Raw JD Text
            </button>
          </div>

          <form onSubmit={handleAnalyze} className="space-y-6">
            {inputType === "url" ? (
              <div className="space-y-2">
                <label className="text-sm font-semibold text-slate-300">Job Description URL</label>
                <div className="flex gap-3">
                  <div className="relative flex-1">
                    <input
                      type="url"
                      placeholder="https://www.linkedin.com/jobs/view/123456..."
                      value={urlInput}
                      onChange={(e) => setUrlInput(e.target.value)}
                      disabled={loading}
                      className="w-full bg-slate-950 border border-slate-800 hover:border-slate-700 focus:border-amber-500 focus:ring-1 focus:ring-amber-500/30 rounded-xl px-4 py-3.5 text-sm text-white placeholder-slate-500 transition-all outline-none"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={loading}
                    className="bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-600 hover:to-amber-700 text-slate-950 font-bold px-6 rounded-xl flex items-center gap-2 transition-all active:scale-95 disabled:opacity-50 disabled:pointer-events-none shadow-lg shadow-amber-500/10"
                  >
                    {loading ? <Loader2 className="w-5 h-5 animate-spin" /> : "Analyze URL"}
                    <ArrowRight size={16} />
                  </button>
                </div>
                <p className="text-[11px] text-slate-500 flex items-center gap-1">
                  <Info size={12} /> Scrapes render-blocked content dynamically via browser-act chrome headless profiles.
                </p>
              </div>
            ) : (
              <div className="space-y-2">
                <label className="text-sm font-semibold text-slate-300">Pasted JD Document Text</label>
                <textarea
                  rows={8}
                  placeholder="Paste the job description, role overview, technical requirements, and email outreach addresses here..."
                  value={textInput}
                  onChange={(e) => setTextInput(e.target.value)}
                  disabled={loading}
                  className="w-full bg-slate-950 border border-slate-800 hover:border-slate-700 focus:border-amber-500 focus:ring-1 focus:ring-amber-500/30 rounded-xl p-4 text-sm text-white placeholder-slate-500 transition-all outline-none resize-y"
                />
                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={loading}
                    className="bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-600 hover:to-amber-700 text-slate-950 font-bold px-6 py-3 rounded-xl flex items-center gap-2 transition-all active:scale-95 disabled:opacity-50 disabled:pointer-events-none shadow-lg shadow-amber-500/10"
                  >
                    {loading ? <Loader2 className="w-5 h-5 animate-spin" /> : "Analyze JD Text"}
                    <ArrowRight size={16} />
                  </button>
                </div>
              </div>
            )}
          </form>
        </div>

        {/* Loading Progress State */}
        {loading && (
          <div className="bg-slate-900/30 border border-slate-800 rounded-2xl p-8 flex flex-col items-center justify-center space-y-6 animate-pulse">
            <div className="relative w-16 h-16">
              <div className="absolute inset-0 rounded-full border-4 border-amber-500/20 border-t-amber-400 animate-spin"></div>
            </div>
            <div className="text-center space-y-2">
              <h3 className="text-lg font-bold text-white">Analyzing Job Description</h3>
              <p className="text-sm text-slate-400 font-mono bg-slate-950/60 px-4 py-1.5 rounded-full border border-slate-800/80">
                {progressMsg}
              </p>
            </div>

            {/* Stepper visualization */}
            <div className="flex items-center gap-2 max-w-lg w-full text-xs">
              {steps.map((_, i) => (
                <React.Fragment key={i}>
                  <div className={`w-6 h-6 rounded-full flex items-center justify-center border font-semibold ${
                    progressStep > i 
                      ? "bg-amber-500/20 text-amber-400 border-amber-500/40" 
                      : progressStep === i
                      ? "bg-slate-800 text-white border-amber-500 animate-bounce"
                      : "bg-slate-950 text-slate-600 border-slate-900"
                  }`}>
                    {progressStep > i ? <Check size={12} /> : i + 1}
                  </div>
                  {i < steps.length - 1 && (
                    <div className={`flex-1 h-0.5 ${progressStep > i ? "bg-amber-500/30" : "bg-slate-900"}`}></div>
                  )}
                </React.Fragment>
              ))}
            </div>
          </div>
        )}

        {/* Result Dashboard */}
        {result && result.job && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
            
            {/* Left Column: Parsed Info & Match Score (4 cols) */}
            <div className="lg:col-span-5 space-y-8">
              
              {/* Job Details Card */}
              <div className="bg-slate-900/40 backdrop-blur-md border border-slate-800/85 rounded-2xl p-6 space-y-4">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-bold font-mono px-2 py-0.5 rounded bg-amber-500/10 border border-amber-500/20 text-amber-400 uppercase">
                    Parsed JD
                  </span>
                  <span className={`text-[10px] font-bold font-mono px-2.5 py-0.5 rounded-full border ${
                    result.job.Status === "Outreach Sent"
                      ? "bg-emerald-950/80 text-emerald-400 border-emerald-800/80"
                      : "bg-slate-950/80 text-slate-400 border-slate-800/80"
                  }`}>
                    {result.job.Status}
                  </span>
                </div>
                
                <div>
                  <h2 className="text-xl font-bold text-white tracking-tight">{result.job.Title}</h2>
                  <div className="flex items-center gap-1.5 mt-1 text-slate-300 text-sm">
                    <Building2 size={14} className="text-slate-500" />
                    <span className="font-semibold">{result.job.Company}</span>
                  </div>
                  <div className="flex items-center gap-1.5 mt-1 text-slate-400 text-xs">
                    <MapPin size={12} className="text-slate-500" />
                    <span>{result.job.Location}</span>
                  </div>
                </div>

                <div className="border-t border-slate-800/60 pt-4 space-y-3 text-xs">
                  {result.job.ContactEmail && (
                    <div className="flex items-center justify-between bg-slate-950/50 p-2.5 rounded-xl border border-slate-800/60">
                      <span className="text-slate-500">Contact Email:</span>
                      <span className="font-mono text-slate-300 font-bold flex items-center gap-1">
                        <Mail size={12} className="text-amber-500/70" />
                        {result.job.ContactEmail}
                      </span>
                    </div>
                  )}
                  {result.job.ReferenceURL && result.job.ReferenceURL.startsWith("http") && (
                    <div className="flex items-center justify-between">
                      <span className="text-slate-500">Source Link:</span>
                      <a
                        href={result.job.ReferenceURL}
                        target="_blank"
                        rel="noreferrer"
                        className="text-amber-400 hover:text-amber-300 font-semibold flex items-center gap-1 hover:underline"
                      >
                        Open Source <ExternalLink size={12} />
                      </a>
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
                  {result.cvEvaluated && (
                    <span className="text-[10px] font-mono text-emerald-400 flex items-center gap-1">
                      <CheckCircle2 size={10} /> Evaluated with CV
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-6">
                  {/* Visual Radial Ring */}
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
                        strokeDasharray={`${result.score || 0}, 100`}
                        strokeWidth="2.5"
                        strokeLinecap="round"
                        stroke="currentColor"
                        fill="transparent"
                        d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                      />
                    </svg>
                    <div className="absolute flex flex-col items-center justify-center">
                      <span className="text-2xl font-black text-white">{result.score || 0}%</span>
                      <span className="text-[8px] font-mono text-slate-500 tracking-wider">MATCH</span>
                    </div>
                  </div>

                  <div className="flex-1 space-y-1">
                    <div className="text-xs text-slate-400">Acceptance Chance:</div>
                    <div className="text-lg font-extrabold text-white">{result.acceptanceChance || 0}%</div>
                    <div className="w-full bg-slate-950 h-1.5 rounded-full overflow-hidden border border-slate-800/80">
                      <div 
                        className="bg-gradient-to-r from-amber-500 to-emerald-500 h-full rounded-full" 
                        style={{ width: `${result.acceptanceChance || 0}%` }}
                      ></div>
                    </div>
                  </div>
                </div>

                {result.reasoning && (
                  <div className="bg-slate-950/60 p-4 rounded-xl border border-slate-800/80 text-xs text-slate-300 leading-relaxed">
                    <strong className="text-amber-400 block mb-1">AI Reasoning:</strong>
                    {result.reasoning}
                  </div>
                )}

                {result.prepTopics && result.prepTopics.length > 0 && (
                  <div className="space-y-2">
                    <span className="text-xs font-semibold text-slate-400 block">Interview Topics to Prep:</span>
                    <div className="flex flex-wrap gap-1.5">
                      {result.prepTopics.map((topic, i) => (
                        <span key={i} className="text-[10px] font-mono px-2 py-0.5 rounded-md bg-slate-950 border border-slate-800 text-slate-300">
                          {topic}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>

            </div>

            {/* Right Column: HR Match & Outreach Draft (7 cols) */}
            <div className="lg:col-span-7 space-y-8">
              
              {/* Alert: Extracted email add notification */}
              {result.extractedEmail && (
                <div className="bg-emerald-950/20 border border-emerald-900/60 rounded-2xl p-4 flex gap-3 text-xs">
                  <CheckCircle2 className="text-emerald-400 flex-shrink-0 mt-0.5" size={16} />
                  <div>
                    <span className="font-bold text-white block mb-0.5">Extracted Recruiter Email Detected</span>
                    <p className="text-slate-300">
                      An outreach email address (<span className="font-mono text-emerald-400 font-bold">{result.extractedEmail}</span>) was parsed from the job description.
                      {result.extractedEmailAdded 
                        ? " This address has been registered as a new recruiter contact and synced to your database."
                        : " This address is already saved in your HR contact pool."}
                    </p>
                  </div>
                </div>
              )}

              {/* Matched HR / Recruiter list */}
              <div className="bg-slate-900/40 backdrop-blur-md border border-slate-800/85 rounded-2xl p-6 space-y-4">
                <h3 className="text-lg font-bold text-white flex items-center gap-1.5">
                  <Building2 className="text-amber-400" size={18} />
                  Recruiter Outreach Pipeline
                </h3>

                <div className="space-y-3">
                  {/* Extracted Pseudo-Recruiter Option */}
                  {result.extractedEmail && (!result.matchedContacts || result.matchedContacts.length === 0) && (
                    <div 
                      onClick={() => {
                        setSelectedContact({
                          firstName: "HR",
                          lastName: "Recruiter",
                          company_name: result.job?.Company || "Company",
                          proEmail: result.extractedEmail,
                          job_title: "Hiring/Recruiting Team"
                        });
                        setEmailTo(result.extractedEmail || "");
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
                          <div className="text-xs font-extrabold text-white">Extracted Recruiter</div>
                          <div className="text-[10px] text-slate-400 font-mono mt-0.5">{result.extractedEmail}</div>
                        </div>
                      </div>
                      <span className="text-[10px] font-mono text-amber-400 uppercase font-bold">JD Extracted</span>
                    </div>
                  )}

                  {/* Normal Database HR Match List */}
                  {result.matchedContacts && result.matchedContacts.length > 0 ? (
                    result.matchedContacts.map((contact, i) => {
                      const email = contact.proEmail || contact.linkedinEmail || "";
                      const isSelected = selectedContact?.proEmail === contact.proEmail && selectedContact?.linkedinEmail === contact.linkedinEmail;
                      
                      return (
                        <div
                          key={i}
                          onClick={() => {
                            setSelectedContact(contact);
                            setEmailTo(email);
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
                              <div className="text-[10px] text-slate-400 font-mono mt-0.5">{email}</div>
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
                    !result.extractedEmail && (
                      <div className="bg-slate-950/50 p-4 rounded-xl border border-slate-800/80 text-center text-xs text-slate-500">
                        No database HR matching contacts found for {result.job.Company}. Outreaches can still be sent if you extract or find recruiter contacts manually.
                      </div>
                    )
                  )}
                </div>
              </div>

              {/* Outreach Email Draft Editor */}
              {selectedContact && result.emailDraft && (
                <div className="bg-slate-900/40 backdrop-blur-md border border-slate-800/85 rounded-2xl p-6 space-y-4">
                  <div className="flex items-center justify-between border-b border-slate-800/60 pb-3">
                    <div>
                      <h4 className="text-sm font-extrabold text-white">Tailored Outreach Draft</h4>
                    </div>
                    <span className="text-[9px] font-mono text-slate-500">Attachments: my_resume.pdf</span>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <div className="space-y-1">
                      <label className="text-[11px] font-bold text-slate-400 uppercase tracking-wide">To (Recipient)</label>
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
                      <label className="text-[11px] font-bold text-slate-400 uppercase tracking-wide">Email Content Body</label>
                      <textarea
                        rows={12}
                        value={emailBody}
                        onChange={(e) => setEmailBody(e.target.value)}
                        className="w-full bg-slate-950 border border-slate-800 hover:border-slate-700 focus:border-amber-500 rounded-xl p-3.5 text-xs text-white placeholder-slate-500 outline-none transition-all resize-y font-sans leading-relaxed"
                      />
                    </div>

                    <div className="flex justify-end">
                      <button
                        onClick={handleSendEmail}
                        disabled={sendingEmail}
                        className="bg-gradient-to-r from-emerald-500 to-emerald-600 hover:from-emerald-600 hover:to-emerald-700 text-slate-950 font-bold px-6 py-2.5 rounded-xl flex items-center gap-2 transition-all active:scale-95 disabled:opacity-50 disabled:pointer-events-none shadow-lg shadow-emerald-500/10 text-xs"
                      >
                        {sendingEmail ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send size={14} />}
                        Shoot Outreach Email
                      </button>
                    </div>
                  </div>
                </div>
              )}

            </div>

          </div>
        )}

      </div>
    </div>
  );
}
