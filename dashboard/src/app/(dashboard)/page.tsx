import fs from 'fs';
import path from 'path';
import { Suspense } from 'react';
import JobClient, { Job } from '@/components/ui/JobClient';
import PipelineRunner from '@/components/ui/PipelineRunner';
import CustomSearchBar from '@/components/ui/CustomSearchBar';
import OffersTracker from '@/components/ui/OffersTracker';
import { getDb } from '@/app/lib/db';
import { Sparkles, Briefcase, FileText, Send, Clock, UserCheck, CheckCircle2, Zap } from 'lucide-react';

export default async function Home() {
  let rawJobs: any[] = [];
  let offersCount = 0;

  // 1. Try querying MongoDB first
  try {
    const db = await getDb();
    if (db) {
      const dbJobs = await db.collection('jobs')
        .find({})
        .sort({ updated_at: -1, _id: -1 })
        .toArray();
      
      if (dbJobs && dbJobs.length > 0) {
        rawJobs = dbJobs.map((doc: any) => ({
          ...doc,
          _id: doc._id.toString()
        }));
      }

      offersCount = await db.collection('received_emails').countDocuments({ "classification.intent": "OFFER" });
    }
  } catch (dbErr) {
    console.warn("Could not load jobs directly from MongoDB in Server Component:", dbErr);
  }

  // 2. Fallback to reading frontend_jobs.json if MongoDB returned empty
  if (rawJobs.length === 0) {
    const jobsPath = path.join(process.cwd(), '..', 'frontend_jobs.json');
    if (fs.existsSync(jobsPath)) {
      try {
        const data = fs.readFileSync(jobsPath, 'utf-8');
        if (data.trim()) {
          rawJobs = JSON.parse(data);
        }
      } catch (err) {
        console.error("Error reading jobs json:", err);
      }
    }
  }

  const jobList: Job[] = rawJobs.map((job: any) => {
    const title = job.Title || job.title || "Job Title";
    const company = job.Company || job.company || "Company";
    const refUrl = job.ReferenceURL || job.ReferenceUrl || job.url || "";
    const description = job.Description || job.description || "";
    const contactEmail = job.ContactEmail || job.contactEmail || "";
    const status = job.Status || "Filtered";
    const score = typeof job.Score === 'number' ? job.Score : 0;
    const sent_emails = Array.isArray(job.sent_emails) ? job.sent_emails : [];
    const autoApplied = !!job.autoApplied || status.toLowerCase().includes("auto-applied");

    return {
      _id: job._id || undefined,
      Title: title,
      title: title,
      Company: company,
      company: company,
      Location: job.Location || job.location || "Remote",
      location: job.Location || job.location || "Remote",
      ContactEmail: contactEmail,
      contactEmail: contactEmail,
      Description: description,
      description: description,
      ReferenceURL: refUrl,
      Status: status,
      Score: score,
      Source: job.Source || job.source || (refUrl.includes("linkedin") ? "LinkedIn" : "Indeed"),
      DatePosted: job.DatePosted || job.date_posted || "Recent",
      reasoning: job.reasoning || "",
      autoApplied: autoApplied,
      sent_emails: sent_emails
    };
  });

  const totalJobs = jobList.length;
  const autoAppliedJobs = jobList.filter(j => j.autoApplied || j.Status?.toLowerCase().includes("auto-applied")).length;
  const outreachSentJobs = jobList.filter(j => j.Status?.toLowerCase().includes("outreach sent") || (j.sent_emails && j.sent_emails.length > 0)).length;
  const filteredReadyJobs = jobList.filter(j => !j.autoApplied && !j.Status?.toLowerCase().includes("outreach sent")).length;

  return (
    <main className="min-h-screen bg-slate-950 text-slate-100 p-4 sm:p-6 lg:p-8 font-sans antialiased">
      <div className="max-w-7xl mx-auto space-y-6">

        {/* Header Banner */}
        <div className="bg-slate-900/80 border border-slate-800/80 rounded-3xl p-6 shadow-xl backdrop-blur-md flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="space-y-1">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-2xl bg-indigo-500/10 border border-indigo-500/20 text-indigo-400 flex items-center justify-center shadow-inner">
                <Briefcase className="w-6 h-6" />
              </div>
              <div>
                <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-white flex items-center gap-2">
                  Job Hunt Dashboard
                  <Sparkles className="w-5 h-5 text-indigo-400" />
                </h1>
                <p className="text-slate-400 text-xs sm:text-sm">
                  Pluggable multi-provider scraper, 2-tier fast filtering, and AI outreach automation.
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Summary Stat Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-slate-900/60 border border-slate-800/80 rounded-2xl p-4 flex items-center justify-between shadow-lg hover:border-emerald-500/40 transition-all group">
            <div>
              <p className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider text-emerald-400">Offers Received</p>
              <h3 className="text-2xl font-black text-emerald-400 mt-0.5">{offersCount}</h3>
              <p className="text-[10px] text-slate-500 mt-0.5">Formal Job Contracts</p>
            </div>
            <div className="w-10 h-10 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 flex items-center justify-center group-hover:scale-110 transition-transform">
              <CheckCircle2 size={20} />
            </div>
          </div>

          <div className="bg-slate-900/60 border border-slate-800/80 rounded-2xl p-4 flex items-center justify-between shadow-lg hover:border-indigo-500/40 transition-all group">
            <div>
              <p className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">Filtered JDs</p>
              <h3 className="text-2xl font-black text-white mt-0.5">{totalJobs}</h3>
              <p className="text-[10px] text-slate-500 mt-0.5">Qualified Database Records</p>
            </div>
            <div className="w-10 h-10 rounded-2xl bg-indigo-500/10 border border-indigo-500/20 text-indigo-400 flex items-center justify-center group-hover:scale-110 transition-transform">
              <Briefcase size={20} />
            </div>
          </div>

          <div className="bg-slate-900/60 border border-slate-800/80 rounded-2xl p-4 flex items-center justify-between shadow-lg hover:border-emerald-500/40 transition-all group">
            <div>
              <p className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">Auto-Applied</p>
              <h3 className="text-2xl font-black text-emerald-300 mt-0.5">{autoAppliedJobs}</h3>
              <p className="text-[10px] text-slate-500 mt-0.5">Dispatched in Background</p>
            </div>
            <div className="w-10 h-10 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 flex items-center justify-center group-hover:scale-110 transition-transform">
              <Zap size={20} />
            </div>
          </div>

          <div className="bg-slate-900/60 border border-slate-800/80 rounded-2xl p-4 flex items-center justify-between shadow-lg hover:border-amber-500/40 transition-all group">
            <div>
              <p className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">Ready for Review</p>
              <h3 className="text-2xl font-black text-amber-400 mt-0.5">{filteredReadyJobs}</h3>
              <p className="text-[10px] text-slate-500 mt-0.5">Awaiting JD Parser Action</p>
            </div>
            <div className="w-10 h-10 rounded-2xl bg-amber-500/10 border border-amber-500/20 text-amber-400 flex items-center justify-center group-hover:scale-110 transition-transform">
              <Clock size={20} />
            </div>
          </div>
        </div>

        {/* Custom Search Bar */}
        <CustomSearchBar />

        {/* Redesigned Pipeline Runner (with embedded Provider Config tabs) */}
        <PipelineRunner />

        {/* Recruitment Replies & Offers Tracker */}
        <OffersTracker />

        {/* Filtered Scraped Jobs Grid with 'Forward to JD Parser' CTAs */}
        <div className="pt-4 border-t border-slate-800/80">
          <Suspense fallback={<div className="p-8 text-center text-xs text-slate-500">Loading jobs...</div>}>
            <JobClient initialJobs={jobList} />
          </Suspense>
        </div>

      </div>
    </main>
  );
}
