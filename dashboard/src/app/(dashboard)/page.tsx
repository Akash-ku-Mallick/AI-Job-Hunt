import fs from 'fs';
import path from 'path';
import JobClient, { Job } from '@/components/ui/JobClient';
import PipelineRunner from '@/components/ui/PipelineRunner';
import CustomSearchBar from '@/components/ui/CustomSearchBar';
import OffersTracker from '@/components/ui/OffersTracker';
import { getDb } from '@/app/lib/db';
import { Sparkles, Briefcase, FileText, Send, Clock, UserCheck, CheckCircle2 } from 'lucide-react';

export default async function Home() {
  // Read jobs from the root frontend_jobs.json
  const jobsPath = path.join(process.cwd(), '..', 'frontend_jobs.json');
  let jobs: any[] = [];
  if (fs.existsSync(jobsPath)) {
    try {
      const data = fs.readFileSync(jobsPath, 'utf-8');
      if (data.trim()) {
        jobs = JSON.parse(data);
      }
    } catch (err) {
      console.error("Error reading jobs json:", err);
    }
  }

  // Also read the outputs directory to see what's generated
  const outputsPath = path.join(process.cwd(), '..', 'outputs');

  // We'll pass the raw jobs down to a Client component where state lives
  const jobList: Job[] = jobs.map((job: any) => {
    // Sanitize folder name exactly like Python logic
    let folderName = `${job.Company}_${job.Title}`;
    folderName = folderName.replace(/[^a-zA-Z0-9\s_-]/g, '');
    folderName = folderName.replace(/[\s-]+/g, '_');
    folderName = folderName.replace(/_+/g, '_').replace(/^_|_$/g, '');

    // Check if cover letter exists
    let coverLetterText = '';
    try {
      const clPath = path.join(outputsPath, folderName, 'cover_letter.json');
      if (fs.existsSync(clPath)) {
        const clData = JSON.parse(fs.readFileSync(clPath, 'utf-8'));
        if (clData.paragraphs && Array.isArray(clData.paragraphs)) {
          coverLetterText = `${clData.salutation}\n\n${clData.paragraphs.join('\n\n')}\n\n${clData.sign_off}`;
        }
      }
    } catch (e) { }

    return {
      title: job.Title,
      company: job.Company,
      location: job.Location,
      contactEmail: job.ContactEmail || '',
      description: job.Description,
      folderName,
      coverLetterText,
      ReferenceURL: job.ReferenceURL || '',
      Status: job.Status || (coverLetterText ? 'Completed' : 'Pending'),
      Score: typeof job.Score === 'number' ? job.Score : 0,
      Error: job.Error || '',
      sent_emails: Array.isArray(job.sent_emails) ? job.sent_emails : []
    };
  });

  const totalJobs = jobList.length;
  const tailoredJobs = jobList.filter(j => j.coverLetterText).length;
  const contactedJobs = jobList.filter(j => j.contactEmail).length;
  const pendingJobs = totalJobs - contactedJobs;

  let offersCount = 0;
  try {
    const db = await getDb();
    if (db) {
      offersCount = await db.collection('received_emails').countDocuments({ "classification.intent": "OFFER" });
    }
  } catch (e) {}


  return (
    <main className="min-h-screen bg-slate-950 text-slate-100 p-4 sm:p-6 lg:p-8 font-sans antialiased">
      <div className="max-w-7xl mx-auto space-y-6">

        {/* Material 3 App Header */}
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
                  Manage AI-tailored resume applications, dispatch outreach emails, and run automated scrapers.
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Material 3 Summary Stat Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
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
              <p className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">Total Scraped</p>
              <h3 className="text-2xl font-black text-white mt-0.5">{totalJobs}</h3>
              <p className="text-[10px] text-slate-500 mt-0.5">Active Job Postings</p>
            </div>
            <div className="w-10 h-10 rounded-2xl bg-indigo-500/10 border border-indigo-500/20 text-indigo-400 flex items-center justify-center group-hover:scale-110 transition-transform">
              <Briefcase size={20} />
            </div>
          </div>

          <div className="bg-slate-900/60 border border-slate-800/80 rounded-2xl p-4 flex items-center justify-between shadow-lg hover:border-indigo-500/40 transition-all group">
            <div>
              <p className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">Tailored CVs</p>
              <h3 className="text-2xl font-black text-slate-300 mt-0.5">{tailoredJobs}</h3>
              <p className="text-[10px] text-slate-500 mt-0.5">AI Applications Ready</p>
            </div>
            <div className="w-10 h-10 rounded-2xl bg-indigo-500/10 border border-indigo-500/20 text-slate-400 flex items-center justify-center group-hover:scale-110 transition-transform">
              <FileText size={20} />
            </div>
          </div>

          <div className="bg-slate-900/60 border border-slate-800/80 rounded-2xl p-4 flex items-center justify-between shadow-lg hover:border-blue-500/40 transition-all group">
            <div>
              <p className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">HR Outreach</p>
              <h3 className="text-2xl font-black text-blue-400 mt-0.5">{contactedJobs}</h3>
              <p className="text-[10px] text-slate-500 mt-0.5">Recruiters Linked</p>
            </div>
            <div className="w-10 h-10 rounded-2xl bg-blue-500/10 border border-blue-500/20 text-blue-400 flex items-center justify-center group-hover:scale-110 transition-transform">
              <UserCheck size={20} />
            </div>
          </div>

          <div className="bg-slate-900/60 border border-slate-800/80 rounded-2xl p-4 flex items-center justify-between shadow-lg hover:border-amber-500/40 transition-all group">
            <div>
              <p className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">Pending Action</p>
              <h3 className="text-2xl font-black text-amber-400 mt-0.5">{pendingJobs}</h3>
              <p className="text-[10px] text-slate-500 mt-0.5">Awaiting Review</p>
            </div>
            <div className="w-10 h-10 rounded-2xl bg-amber-500/10 border border-amber-500/20 text-amber-400 flex items-center justify-center group-hover:scale-110 transition-transform">
              <Clock size={20} />
            </div>
          </div>
        </div>


        {/* Custom Search Bar */}
        <CustomSearchBar />

        {/* Pipeline Runner Terminal */}
        <PipelineRunner />

        {/* Recruitment Replies & Offers Tracker */}
        <OffersTracker />

        {/* Generated Applications Grid */}
        <div className="pt-4 border-t border-slate-800/80">
          <JobClient initialJobs={jobList} />
        </div>


      </div>
    </main>
  );
}
