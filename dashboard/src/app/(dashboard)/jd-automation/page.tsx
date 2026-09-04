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
  Phone,
  PhoneCall,
  MessageSquare,
  Copy,
  ExternalLink, 
  Send, 
  Check, 
  Calendar,
  Layers,
  ChevronRight,
  ChevronDown,
  ChevronUp,
  ShieldCheck,
  Search,
  Info
} from "lucide-react";
import { toast, Toaster } from "react-hot-toast";

interface Job {
  Title: string;
  Company: string;
  normalized_company: string;
  Location: string;
  ContactEmail: string;
  ContactPhone?: string;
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
  proPhone?: string;
  phone?: string;
  linkedinUrl?: string;
  tags?: string[];
}

interface EmailDraft {
  subject: string;
  body: string;
}

interface SourceLink {
  title: string;
  url: string;
}

interface CompanyResearch {
  company_detail?: string;
  companyDetail?: string;
  source_type?: string;
  sourceType?: string;
  research_summary?: string;
  researchSummary?: string;
  snippets_used?: string[];
  snippetsUsed?: string[];
  source_url?: string;
  sourceUrl?: string;
  source_links?: SourceLink[];
  sourceLinks?: SourceLink[];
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
  extractedPhone?: string;
  extractedPhoneAdded?: boolean;
  companyDetail?: string;
  companyResearch?: CompanyResearch;
  emailDraft?: EmailDraft;
  whatsappDraft?: string;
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
  const [showSnippets, setShowSnippets] = useState(false);
  
  // Outreach tab & Contact states
  const [activeTab, setActiveTab] = useState<"email" | "whatsapp">("email");
  const [selectedContact, setSelectedContact] = useState<HRContact | null>(null);
  
  // Email Customization & Sending
  const [emailTo, setEmailTo] = useState("");
  const [emailCc, setEmailCc] = useState("");
  const [emailBcc, setEmailBcc] = useState("");
  const [emailSubject, setEmailSubject] = useState("");
  const [emailBody, setEmailBody] = useState("");
  const [sendingEmail, setSendingEmail] = useState(false);

  // WhatsApp / Phone Customization
  const [phoneTo, setPhoneTo] = useState("");
  const [whatsappBody, setWhatsappBody] = useState("");
  const [launchingWhatsApp, setLaunchingWhatsApp] = useState(false);

  // AI Refinement states
  const [refinePrompt, setRefinePrompt] = useState("");
  const [refining, setRefining] = useState(false);
  const [refineStatus, setRefineStatus] = useState("");

  // Stepper messages for loading animation
  const steps = [
    "Scraping Job Description page content...",
    "Extracting structured details with Ollama (Llama 3.2)...",
    "Researching company product, tech stack, and recent news...",
    "Matching company against database HR contacts & evaluating CV...",
    "Building tailored outreach email & saving job..."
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
    setPhoneTo("");
    setWhatsappBody("");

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

        if (data.whatsappDraft) {
          setWhatsappBody(data.whatsappDraft);
        }

        if (data.extractedPhone) {
          setPhoneTo(data.extractedPhone);
          setActiveTab("whatsapp");
        } else {
          setActiveTab("email");
        }
        
        // Auto-select first contact if matches exist
        if (data.matchedContacts && data.matchedContacts.length > 0) {
          const firstContact = data.matchedContacts[0];
          setSelectedContact(firstContact);
          setEmailTo(firstContact.proEmail || firstContact.linkedinEmail || "");
          setPhoneTo(firstContact.proPhone || firstContact.phone || data.extractedPhone || "");
          setEmailCc("");
          setEmailBcc("");
        } else if (data.extractedEmail || data.extractedPhone) {
          // If no HR matches but we extracted email or phone, create a pseudo-contact to select
          const pseudoContact = {
            firstName: "HR",
            lastName: "Recruiter",
            company_name: data.job?.Company || "Company",
            proEmail: data.extractedEmail,
            proPhone: data.extractedPhone,
            phone: data.extractedPhone,
            job_title: "Hiring/Recruiting Team"
          };
          setSelectedContact(pseudoContact);
          setEmailTo(data.extractedEmail || "");
          setPhoneTo(data.extractedPhone || "");
          setEmailCc("");
          setEmailBcc("");
        } else {
          setEmailTo("");
          setEmailCc("");
          setEmailBcc("");
          setPhoneTo("");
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

  const handleLaunchWhatsApp = async () => {
    if (!phoneTo.trim()) {
      toast.error("Recipient phone number is required for WhatsApp outreach.");
      return;
    }

    setLaunchingWhatsApp(true);
    try {
      const companyClean = result?.job?.Company || (selectedContact ? selectedContact.company_name : null) || "Company";
      const titleClean = result?.job?.Title || (selectedContact ? selectedContact.job_title : null) || "Role";

      const res = await fetch("/api/outreach/phone", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contactPhone: phoneTo.trim(),
          messageText: whatsappBody,
          jobTitle: titleClean,
          company: companyClean,
          referenceUrl: result?.job?.ReferenceURL || "",
          channel: "whatsapp"
        })
      });

      const data = await res.json();
      if (res.ok && data.success) {
        toast.success(`Opening WhatsApp Chat with ${phoneTo.trim()}...`);
        window.open(data.waUrl, '_blank');

        if (result && result.job) {
          setResult({
            ...result,
            job: {
              ...result.job,
              Status: "Outreach Sent (WhatsApp)"
            }
          });
        }
      } else {
        toast.error(data.error || "Failed to launch WhatsApp outreach.");
      }
    } catch (err: any) {
      toast.error("Error launching WhatsApp: " + err.message);
    } finally {
      setLaunchingWhatsApp(false);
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
          prompt: refinePrompt.trim()
        })
      });

      if (!res.ok) {
        throw new Error(`Server returned error: ${res.statusText}`);
      }

      if (!res.body) {
        throw new Error("No response body received from server");
      }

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
            if (parsed.status === 'connecting') {
              setRefineStatus(parsed.message);
            } else if (parsed.status === 'generating') {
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
              // Clean up markdown block wrapping if present
              setEmailBody((currentBody) => {
                let cleaned = currentBody.trim();
                if (cleaned.startsWith("```")) {
                  const firstNewLine = cleaned.indexOf("\n");
                  if (firstNewLine !== -1) {
                    cleaned = cleaned.substring(firstNewLine + 1);
                  } else {
                    cleaned = cleaned.replace(/^```[a-zA-Z]*/, "");
                  }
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
            console.error("Error parsing stream line:", line, e);
            if (e.message && line.includes('"status":"error"')) {
              throw e;
            }
          }
        }
      }
      
      setRefinePrompt("");
    } catch (err: any) {
      console.error(err);
      setRefineStatus(`Failed: ${err.message}`);
      toast.error(err.message || "An error occurred during refinement.");
    } finally {
      setRefining(false);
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
                  {result.job.ContactPhone && (
                    <div className="flex items-center justify-between bg-slate-950/50 p-2.5 rounded-xl border border-slate-800/60">
                      <span className="text-slate-500">Contact Phone / WhatsApp:</span>
                      <span className="font-mono text-emerald-400 font-bold flex items-center gap-1">
                        <Phone size={12} className="text-emerald-500/70" />
                        {result.job.ContactPhone}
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
              
              {/* Alert Banners: Company Research, Extracted Email & Phone Notifications */}
              <div className="space-y-3">
                {/* AI Company Research & Source Verification Card */}
                {(result.companyResearch || result.companyDetail) && (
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
                          {result.companyResearch?.sourceType || result.companyResearch?.source_type || "Scraped Job Description"}
                        </span>
                      </div>
                    </div>

                    <div className="bg-slate-950/70 p-3.5 rounded-xl border border-slate-800/80 space-y-1.5">
                      <div className="text-[10px] font-bold font-mono text-slate-500 uppercase tracking-wider">
                        Synthesized Outreach Detail
                      </div>
                      <p className="text-xs text-amber-200 font-medium leading-relaxed italic">
                        "{result.companyResearch?.companyDetail || result.companyResearch?.company_detail || result.companyDetail}"
                      </p>
                    </div>

                    {(result.companyResearch?.researchSummary || result.companyResearch?.research_summary) && (
                      <p className="text-xs text-slate-300 leading-normal">
                        <strong className="text-slate-200 font-semibold">Research Summary: </strong>
                        {result.companyResearch?.researchSummary || result.companyResearch?.research_summary}
                      </p>
                    )}

                    {/* Primary Source Webpage Link Button */}
                    {(result.companyResearch?.source_url || result.companyResearch?.sourceUrl || (result.job?.ReferenceURL && result.job.ReferenceURL.startsWith("http"))) && (
                      <div className="flex items-center justify-between bg-amber-950/40 p-2.5 rounded-xl border border-amber-500/20 text-xs">
                        <span className="text-slate-400 font-medium">Source Webpage Reference:</span>
                        <a
                          href={result.companyResearch?.source_url || result.companyResearch?.sourceUrl || result.job?.ReferenceURL}
                          target="_blank"
                          rel="noreferrer"
                          className="bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border border-amber-500/40 font-bold px-3 py-1 rounded-lg flex items-center gap-1.5 transition-all hover:underline"
                        >
                          Visit Source Page <ExternalLink size={13} />
                        </a>
                      </div>
                    )}

                    {/* Expandable Snippets Evidence & Links Section */}
                    {((result.companyResearch?.snippetsUsed && result.companyResearch.snippetsUsed.length > 0) ||
                      (result.companyResearch?.snippets_used && result.companyResearch.snippets_used.length > 0) ||
                      (result.companyResearch?.source_links && result.companyResearch.source_links.length > 0)) && (
                      <div className="pt-1 border-t border-slate-800/60">
                        <button
                          onClick={() => setShowSnippets(!showSnippets)}
                          className="flex items-center justify-between w-full text-xs font-semibold text-amber-400 hover:text-amber-300 transition-colors py-1"
                        >
                          <span className="flex items-center gap-1.5">
                            <Search size={13} className="text-amber-400" />
                            View Source Excerpts & Verification Evidence ({
                              (result.companyResearch?.snippetsUsed || result.companyResearch?.snippets_used || []).length
                            })
                          </span>
                          {showSnippets ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                        </button>

                        {showSnippets && (
                          <div className="mt-2 space-y-2 max-h-56 overflow-y-auto pr-1">
                            {/* List of Verified Source Webpage Links */}
                            {((result.companyResearch?.source_links && result.companyResearch.source_links.length > 0) ||
                              (result.companyResearch?.sourceLinks && result.companyResearch.sourceLinks.length > 0)) && (
                              <div className="space-y-1.5 mb-3">
                                <div className="text-[10px] font-bold font-mono text-slate-500 uppercase">Verified Web Source Webpages:</div>
                                {(result.companyResearch?.source_links || result.companyResearch?.sourceLinks || []).map((link, lIdx) => (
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

                            {(result.companyResearch?.snippetsUsed || result.companyResearch?.snippets_used || []).map((snippet, idx) => (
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
                )}

                {result.extractedEmail && (
                  <div className="bg-emerald-950/20 border border-emerald-900/60 rounded-2xl p-4 flex gap-3 text-xs">
                    <CheckCircle2 className="text-emerald-400 flex-shrink-0 mt-0.5" size={16} />
                    <div>
                      <span className="font-bold text-white block mb-0.5">Extracted Recruiter Email Detected</span>
                      <p className="text-slate-300">
                        An outreach email address (<span className="font-mono text-emerald-400 font-bold">{result.extractedEmail}</span>) was parsed from the job description.
                        {result.extractedEmailAdded 
                          ? " Registered as a new recruiter email in your contact pool."
                          : " Already saved in your HR contact pool."}
                      </p>
                    </div>
                  </div>
                )}

                {result.extractedPhone && (
                  <div className="bg-emerald-950/30 border border-emerald-500/40 rounded-2xl p-4 flex gap-3 text-xs shadow-lg shadow-emerald-950/30">
                    <Phone className="text-emerald-400 flex-shrink-0 mt-0.5 animate-pulse" size={16} />
                    <div className="flex-1">
                      <div className="flex items-center justify-between">
                        <span className="font-extrabold text-white block mb-0.5">Extracted Recruiter Contact / WhatsApp Number</span>
                        <span className="text-[9px] font-mono font-bold px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                          WhatsApp Ready
                        </span>
                      </div>
                      <p className="text-slate-300 mt-1">
                        A direct phone number (<span className="font-mono text-emerald-400 font-bold">{result.extractedPhone}</span>) was parsed for CV sharing.
                        {result.extractedPhoneAdded 
                          ? " Registered as a new recruiter phone contact in your database."
                          : " Already exists in your contact pool."}
                      </p>
                    </div>
                  </div>
                )}
              </div>

              {/* Matched HR / Recruiter list */}
              <div className="bg-slate-900/40 backdrop-blur-md border border-slate-800/85 rounded-2xl p-6 space-y-4">
                <h3 className="text-lg font-bold text-white flex items-center gap-1.5">
                  <Building2 className="text-amber-400" size={18} />
                  Recruiter Outreach Pipeline
                </h3>

                <div className="space-y-3">
                  {/* Extracted Email Pseudo-Recruiter Option */}
                  {result.extractedEmail && (!result.matchedContacts || result.matchedContacts.length === 0) && (
                    <div 
                      onClick={() => {
                        setSelectedContact({
                          firstName: "HR",
                          lastName: "Recruiter (Email)",
                          company_name: result.job?.Company || "Company",
                          proEmail: result.extractedEmail,
                          job_title: "Hiring/Recruiting Team"
                        });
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

                  {/* Extracted Phone Pseudo-Recruiter Option */}
                  {result.extractedPhone && (
                    <div 
                      onClick={() => {
                        setSelectedContact({
                          firstName: "HR",
                          lastName: "Recruiter (WhatsApp)",
                          company_name: result.job?.Company || "Company",
                          proPhone: result.extractedPhone,
                          phone: result.extractedPhone,
                          job_title: "Hiring/Recruiting Team"
                        });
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

                  {/* Normal Database HR Match List */}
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
                        No database HR matching contacts found for {result.job.Company}. Outreaches can still be sent if you extract or find recruiter contacts manually.
                      </div>
                    )
                  )}
                </div>
              </div>

              {/* Outreach Suite Card with Channel Tabs */}
              {(selectedContact || result.emailDraft || result.whatsappDraft) && (
                <div className="bg-slate-900/40 backdrop-blur-md border border-slate-800/85 rounded-2xl p-6 space-y-6">
                  
                  {/* Channel Switcher Tabs */}
                  <div className="flex items-center justify-between border-b border-slate-800/60 pb-4">
                    <div className="flex gap-3">
                      <button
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
                    </div>

                    <span className="text-[9px] font-mono text-slate-500 hidden sm:inline">CV Attachment Included</span>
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
                          <label className="text-[11px] font-bold text-slate-400 uppercase tracking-wide">Email Content Body</label>
                          <textarea
                            rows={12}
                            value={emailBody}
                            onChange={(e) => setEmailBody(e.target.value)}
                            className="w-full bg-slate-950 border border-slate-800 hover:border-slate-700 focus:border-amber-500 rounded-xl p-3.5 text-xs text-white placeholder-slate-500 outline-none transition-all resize-y font-sans leading-relaxed"
                          />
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
                              onClick={(e) => {
                                e.preventDefault();
                                handleRefineEmail();
                              }}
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
                        <label className="text-[11px] font-bold text-slate-400 uppercase tracking-wide">WhatsApp Pitch Text</label>
                        <textarea
                          rows={8}
                          value={whatsappBody}
                          onChange={(e) => setWhatsappBody(e.target.value)}
                          placeholder="Type or customize your WhatsApp pitch..."
                          className="w-full bg-slate-950 border border-slate-800 hover:border-slate-700 focus:border-emerald-500 rounded-xl p-3.5 text-xs text-white placeholder-slate-500 outline-none transition-all resize-y font-sans leading-relaxed"
                        />
                      </div>

                      {/* Action toolbar for WhatsApp */}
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

                </div>
              )}

            </div>

          </div>
        )}

      </div>
    </div>
  );
}
