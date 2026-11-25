import { Suspense } from 'react';
import JobClient from '@/components/ui/JobClient';
import PipelineRunner from '@/components/ui/PipelineRunner';
import CustomSearchBar from '@/components/ui/CustomSearchBar';
import OffersTracker from '@/components/ui/OffersTracker';
import DashboardStats from '@/components/ui/DashboardStats';
import AnalyticsOverviewWidget from '@/components/analytics/AnalyticsOverviewWidget';
import { Briefcase } from 'lucide-react';
import PageHeader from '@/components/ui/PageHeader';

export const dynamic = 'force-dynamic';

export default function Home() {

  return (
    <main className="min-h-screen bg-[var(--background)] text-slate-100 font-sans antialiased">
      <PageHeader
        title="Overview"
        icon={Briefcase}
        description="Multi-provider ingestion telemetry, candidate filtering, and dispatch pipelines."
      />
      <div className="p-4 sm:p-6 lg:p-8">
        <div className="max-w-7xl mx-auto space-y-6">

          {/* Summary Stat Cards - Powered by GET /api/jobs/stats via RTK Query */}
          <DashboardStats />

          {/* Stats & Analytics Grid And CTA - Live Pipeline Telemetry */}
          <AnalyticsOverviewWidget />

          {/* Custom Search Bar */}
          <CustomSearchBar />

          {/* Redesigned Pipeline Runner (with embedded Provider Config tabs) */}
          <PipelineRunner />

          {/* Recruitment Replies & Offers Tracker */}
          <OffersTracker />

          {/* Filtered Scraped Jobs Grid - Powered by GET /api/jobs via RTK Query */}
          <div className="pt-4 border-t border-[var(--border-hairline)]">
            <Suspense fallback={<div className="p-8 text-center text-xs text-slate-500 font-mono">Loading jobs...</div>}>
              <JobClient />
            </Suspense>
          </div>

        </div>
      </div>
    </main>
  );
}
