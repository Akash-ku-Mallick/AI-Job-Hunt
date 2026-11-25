import ScraperRunner from '@/components/ui/ScraperRunner';
import CustomSearchBar from '@/components/ui/CustomSearchBar';
import { SearchCode } from 'lucide-react';
import PageHeader from '@/components/ui/PageHeader';

export default function ScraperPage() {
  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 font-sans antialiased">
      <PageHeader
        title="Authenticated Scraper Hub"
        icon={SearchCode}
        description="Manage stealth browser sessions to extract LinkedIn & Indeed job postings safely with anti-bot protection."
      />
      <main className="p-4 sm:p-6 lg:p-8">
      <div className="max-w-7xl mx-auto space-y-6">

        {/* Custom Search URL Bar */}
        <CustomSearchBar />

        {/* Scraper Terminal Runner Container */}
        <div className="grid grid-cols-1 gap-6">
          <ScraperRunner />
        </div>

      </div>
      </main>
    </div>
  );
}
