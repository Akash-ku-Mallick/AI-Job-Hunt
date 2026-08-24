import ScraperRunner from '@/components/ui/ScraperRunner';
import CustomSearchBar from '@/components/ui/CustomSearchBar';
import { SearchCode, ShieldAlert, Sparkles, Globe, Cpu, RefreshCw } from 'lucide-react';

export default function ScraperPage() {
  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 p-4 sm:p-6 lg:p-8 font-sans antialiased">
      <main className="max-w-7xl mx-auto space-y-6">

        {/* Material 3 Header App Bar (Blue Accent Theme) */}
        <div className="bg-slate-900/80 border border-slate-800/80 rounded-3xl p-6 shadow-xl backdrop-blur-md flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="space-y-1">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-2xl bg-blue-500/10 border border-blue-500/20 text-blue-400 flex items-center justify-center shadow-inner">
                <SearchCode className="w-6 h-6" />
              </div>
              <div>
                <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-white flex items-center gap-2">
                  Authenticated Scraper Hub
                  <Sparkles className="w-5 h-5 text-blue-400" />
                </h1>
                <p className="text-slate-400 text-xs sm:text-sm">
                  Manage stealth browser sessions to extract LinkedIn & Indeed job postings safely with anti-bot protection.
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Custom Search URL Bar */}
        <CustomSearchBar />

        {/* Scraper Terminal Runner Container */}
        <div className="grid grid-cols-1 gap-6">
          <ScraperRunner />
        </div>

      </main>
    </div>
  );
}
