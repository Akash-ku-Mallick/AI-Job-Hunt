import fs from 'fs';
import path from 'path';
import { Suspense } from 'react';
import { cookies } from 'next/headers';
import { ObjectId } from 'mongodb';
import { verifyAccessToken } from '@/app/lib/auth';
import JobClient, { Job } from '@/components/ui/JobClient';
import PipelineRunner from '@/components/ui/PipelineRunner';
import CustomSearchBar from '@/components/ui/CustomSearchBar';
import OffersTracker from '@/components/ui/OffersTracker';
import DashboardStats from '@/components/ui/DashboardStats';
import { getDb } from '@/app/lib/db';
import { Sparkles, Briefcase } from 'lucide-react';

export const dynamic = 'force-dynamic';

export default async function Home() {
  let rawJobs: any[] = [];

  // 1. Try querying MongoDB first with user authentication & soft delete filtering
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get('access_token')?.value;
    const authUser = token ? verifyAccessToken(token) : null;

    const db = await getDb();
    if (db) {
      const activeQuery: any = {
        isDeleted: { $ne: true }
      };
      if (authUser?.userId && ObjectId.isValid(authUser.userId)) {
        activeQuery.userId = new ObjectId(authUser.userId);
      }

      const dbJobs = await db.collection('jobs')
        .find(activeQuery)
        .sort({ updated_at: -1, _id: -1 })
        .toArray();
      
      if (dbJobs && dbJobs.length > 0) {
        rawJobs = dbJobs.map((doc: any) => ({
          ...doc,
          _id: doc._id.toString()
        }));
      }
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
          const allFileJobs = JSON.parse(data);
          rawJobs = allFileJobs.filter((j: any) => !j.isDeleted);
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

        {/* Summary Stat Cards - Powered by GET /api/jobs/stats via RTK Query */}
        <DashboardStats />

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
