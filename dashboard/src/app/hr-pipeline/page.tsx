"use client";

import { useState, useEffect, useRef } from "react";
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
  Sparkles
} from "lucide-react";

export default function HRPipelinePage() {
  const [file, setFile] = useState<File | null>(null);
  const [loading, setLoading] = useState(false);
  const [contacts, setContacts] = useState<any[]>([]);
  const [relations, setRelations] = useState<any[]>([]);
  const [dbConnected, setDbConnected] = useState<boolean>(false);
  const [activeTab, setActiveTab] = useState<"contacts" | "relations">("contacts");
  const [searchTerm, setSearchTerm] = useState("");
  const [statusMessage, setStatusMessage] = useState("");
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    fetchContacts();
    fetchRelations();
  }, []);

  const fetchContacts = async () => {
    try {
      const res = await fetch("/api/hr-contacts");
      const data = await res.json();
      if (data.contacts) {
        setContacts(data.contacts);
      }
      setDbConnected(!!data.dbConnected);
    } catch (err) {
      console.error("Error fetching contacts:", err);
    }
  };

  const fetchRelations = async () => {
    try {
      const res = await fetch("/api/relations");
      const data = await res.json();
      if (data.relations) {
        setRelations(data.relations);
      }
    } catch (err) {
      console.error("Error fetching relations:", err);
    }
  };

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

      const res = await fetch("/api/hr-pipeline", {
        method: "POST",
        body: formData,
      });

      const data = await res.json();
      if (res.ok && data.success) {
        setStatusMessage("Pipeline executed successfully!");
        if (data.contacts) {
          setContacts(data.contacts);
        } else {
          fetchContacts();
        }
        fetchRelations();
      } else {
        setStatusMessage(`Pipeline failed: ${data.error || "Unknown error"}`);
      }
    } catch (err: any) {
      setStatusMessage(`Error: ${err.message || "Failed to execute pipeline"}`);
    } finally {
      setLoading(false);
    }
  };

  const handleExportCSV = () => {
    if (contacts.length === 0) return;
    const headers = Object.keys(contacts[0]).filter(k => k !== "_id" && k !== "normalized_company");
    const csvRows = [
      headers.join(","),
      ...contacts.map(row => 
        headers.map(field => {
          const val = row[field] || "";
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
            <span className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-full text-xs font-semibold ${
              dbConnected 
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
              <h3 className="text-2xl font-bold text-white mt-1">{contacts.length}</h3>
            </div>
            <div className="w-10 h-10 bg-indigo-500/10 rounded-lg flex items-center justify-center text-indigo-400">
              <UserCheck size={20} />
            </div>
          </div>

          <div className="bg-slate-800/60 border border-slate-700/60 rounded-xl p-4 flex items-center justify-between">
            <div>
              <p className="text-xs font-medium text-slate-400 uppercase tracking-wider">Enriched Companies</p>
              <h3 className="text-2xl font-bold text-emerald-400 mt-1">{enrichedCount}</h3>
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
                <div className={`p-3 rounded-lg text-xs font-mono flex items-center gap-2 ${
                  statusMessage.includes("Error") || statusMessage.includes("failed") 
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
              className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-all ${
                activeTab === "contacts" 
                  ? "bg-indigo-600 text-white shadow" 
                  : "text-slate-400 hover:text-white"
              }`}
            >
              <UserCheck size={16} />
              Enriched HR Prospects ({contacts.length})
            </button>
            <button
              onClick={() => setActiveTab("relations")}
              className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-all ${
                activeTab === "relations" 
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
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full bg-slate-800 border border-slate-700/80 rounded-xl pl-9 pr-4 py-2 text-sm text-white focus:outline-none focus:border-indigo-500"
            />
          </div>
        </div>

        {/* Content Views */}
        {activeTab === "contacts" ? (
          <div className="bg-slate-800/40 border border-slate-700/70 rounded-2xl overflow-hidden shadow-xl">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm text-slate-300">
                <thead className="bg-slate-800/90 text-slate-400 uppercase text-xs tracking-wider border-b border-slate-700">
                  <tr>
                    <th className="py-3.5 px-4 font-semibold">Name</th>
                    <th className="py-3.5 px-4 font-semibold">Company Name</th>
                    <th className="py-3.5 px-4 font-semibold">Company Website</th>
                    <th className="py-3.5 px-4 font-semibold">Pro / LinkedIn Email</th>
                    <th className="py-3.5 px-4 font-semibold">Job Title / Occupation</th>
                    <th className="py-3.5 px-4 font-semibold">LinkedIn Profile</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800">
                  {filteredContacts.slice(0, 100).map((c, i) => (
                    <tr key={i} className="hover:bg-slate-800/50 transition-colors">
                      <td className="py-3 px-4 font-medium text-white">
                        {c.firstName} {c.lastName}
                      </td>
                      <td className="py-3 px-4">
                        {c.company_name ? (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-indigo-950/80 text-indigo-300 border border-indigo-800/80 text-xs font-semibold">
                            <Building2 size={12} />
                            {c.company_name}
                          </span>
                        ) : (
                          <span className="text-slate-500 italic">Not set</span>
                        )}
                      </td>
                      <td className="py-3 px-4">
                        {c.company_website ? (
                          <a 
                            href={c.company_website.startsWith("http") ? c.company_website : `https://${c.company_website}`} 
                            target="_blank" 
                            rel="noreferrer"
                            className="text-indigo-400 hover:underline inline-flex items-center gap-1 text-xs"
                          >
                            {c.company_website.replace(/^https?:\/\//, '')}
                            <ExternalLink size={12} />
                          </a>
                        ) : (
                          <span className="text-slate-500 italic">None</span>
                        )}
                      </td>
                      <td className="py-3 px-4">
                        {c.proEmail || c.linkedinEmail ? (
                          <span className="inline-flex items-center gap-1 text-emerald-400 text-xs font-mono">
                            <Mail size={12} />
                            {c.proEmail || c.linkedinEmail}
                          </span>
                        ) : (
                          <span className="text-slate-500 italic">None</span>
                        )}
                      </td>
                      <td className="py-3 px-4 max-w-xs truncate text-slate-300 text-xs" title={c.job_title || c.occupation}>
                        {c.job_title || c.occupation || "N/A"}
                      </td>
                      <td className="py-3 px-4">
                        {c.linkedinUrl ? (
                          <a 
                            href={c.linkedinUrl} 
                            target="_blank" 
                            rel="noreferrer"
                            className="text-blue-400 hover:underline inline-flex items-center gap-1 text-xs"
                          >
                            LinkedIn
                            <ExternalLink size={12} />
                          </a>
                        ) : (
                          <span className="text-slate-500 italic">None</span>
                        )}
                      </td>
                    </tr>
                  ))}
                  {filteredContacts.length === 0 && (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-slate-400">
                        No HR contacts found. Drop a CSV file above and click "Run Enrichment & Sync Pipeline".
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            {relations.map((rel, idx) => (
              <div key={idx} className="bg-slate-800/40 border border-slate-700/70 rounded-xl p-5 backdrop-blur-sm">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-700/60 pb-4">
                  <div>
                    <span className="text-xs font-bold uppercase tracking-wider text-indigo-400">Scraped Job</span>
                    <h3 className="text-lg font-bold text-white mt-0.5">{rel.job?.Title || "Untitled Role"}</h3>
                    <p className="text-sm text-slate-300 flex items-center gap-2 mt-1">
                      <Building2 size={14} className="text-slate-400" />
                      {rel.job?.Company || "Unknown Company"}
                      <span className="text-slate-500">•</span>
                      <span className="text-slate-400">{rel.job?.Location || "N/A"}</span>
                    </p>
                  </div>

                  <div className="flex items-center gap-3">
                    <span className={`px-3 py-1 rounded-full text-xs font-semibold ${
                      rel.matchedCount > 0 
                        ? "bg-emerald-950 text-emerald-400 border border-emerald-800" 
                        : "bg-slate-700/60 text-slate-400 border border-slate-600"
                    }`}>
                      {rel.matchedCount} Matching HR Recruiters
                    </span>
                    {rel.job?.ReferenceURL && (
                      <a 
                        href={rel.job.ReferenceURL} 
                        target="_blank" 
                        rel="noreferrer"
                        className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-medium inline-flex items-center gap-1"
                      >
                        View Job Posting
                        <ExternalLink size={12} />
                      </a>
                    )}
                  </div>
                </div>

                {/* Matched HR Contacts */}
                {rel.hrContacts && rel.hrContacts.length > 0 ? (
                  <div className="mt-4 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                    {rel.hrContacts.map((hr: any, hIdx: number) => (
                      <div key={hIdx} className="bg-slate-900/60 border border-slate-700/60 rounded-lg p-3 flex flex-col justify-between">
                        <div>
                          <h4 className="font-semibold text-white text-sm">{hr.firstName} {hr.lastName}</h4>
                          <p className="text-xs text-slate-400 mt-0.5 line-clamp-1">{hr.job_title || hr.occupation || "HR Recruiter"}</p>
                          {hr.proEmail && (
                            <p className="text-xs text-emerald-400 font-mono mt-1 flex items-center gap-1">
                              <Mail size={12} />
                              {hr.proEmail}
                            </p>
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
                          
                          {hr.proEmail && (
                            <a 
                              href={`mailto:${hr.proEmail}`} 
                              className="text-xs bg-emerald-600 hover:bg-emerald-500 text-white px-2 py-1 rounded font-medium"
                            >
                              Email HR
                            </a>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-slate-500 mt-3 italic">
                    No HR recruiters matched yet for this company. Drop a comprehensive HR CSV to auto-connect recruiters.
                  </p>
                )}
              </div>
            ))}
          </div>
        )}

      </div>
    </div>
  );
}
