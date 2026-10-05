import { Suspense } from 'react';
import JobClient from '@/components/ui/JobClient';
import PipelineRunner from '@/components/ui/PipelineRunner';
import CustomSearchBar from '@/components/ui/CustomSearchBar';
import OffersTracker from '@/components/ui/OffersTracker';
import DashboardStats from '@/components/ui/DashboardStats';
import { Briefcase } from 'lucide-react';
import PageHeader from '@/components/ui/PageHeader';

export const dynamic = 'force-dynamic';

export default function Home() {

  return (
    <main className="min-h-screen bg-slate-950 text-slate-100 font-sans antialiased">
      <PageHeader
        title="Job Hunt Dashboard"
        icon={Briefcase}
        description="Pluggable multi-provider scraper, 2-tier fast filtering, and AI outreach automation."
      />
      <div className="p-4 sm:p-6 lg:p-8">
      <div className="max-w-7xl mx-auto space-y-6">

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
      </div>
    </main>
  );
}
