import { Suspense } from 'react';
import JobClient from '@/components/ui/JobClient';
import PipelineRunner from '@/components/ui/PipelineRunner';
import CustomSearchBar from '@/components/ui/CustomSearchBar';
import OffersTracker from '@/components/ui/OffersTracker';
import DashboardStats from '@/components/ui/DashboardStats';
import { Sparkles, Briefcase } from 'lucide-react';

export const dynamic = 'force-dynamic';

export default async function Home() {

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

        {/* Filtered Scraped Jobs Grid - Powered by GET /api/jobs via RTK Query */}
        <div className="pt-4 border-t border-slate-800/80">
          <Suspense fallback={<div className="p-8 text-center text-xs text-slate-500">Loading jobs...</div>}>
            <JobClient />
          </Suspense>
        </div>

      </div>
    </main>
  );
}
