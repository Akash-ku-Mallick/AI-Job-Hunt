import LinkedInConfigurator from '@/components/ui/LinkedInConfigurator';
import IndeedConfigurator from '@/components/ui/IndeedConfigurator';
import HiristConfigurator from '@/components/ui/HiristConfigurator';
import NaukriConfigurator from '@/components/ui/NaukriConfigurator';
import TemplateConfigurator from '@/components/ui/TemplateConfigurator';
import AIPromptConfigurator from '@/components/ui/AIPromptConfigurator';
import OffersTracker from '@/components/ui/OffersTracker';
import { Settings2, Sparkles } from 'lucide-react';

export default function ConfigsPage() {
  return (
    <main className="min-h-screen bg-slate-950 text-slate-100 p-4 sm:p-6 lg:p-8 font-sans antialiased">
      <div className="max-w-7xl mx-auto space-y-6">

        {/* Material 3 App Header */}
        <div className="bg-slate-900/80 border border-slate-800/80 rounded-3xl p-6 shadow-xl backdrop-blur-md flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="space-y-1">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-2xl bg-slate-800 border border-slate-700 text-slate-300 flex items-center justify-center shadow-inner">
                <Settings2 className="w-6 h-6" />
              </div>
              <div>
                <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-white flex items-center gap-2">
                  System & Search Configs
                  <Sparkles className="w-5 h-5 text-indigo-400" />
                </h1>
                <p className="text-slate-400 text-xs sm:text-sm">
                  Configure evaluation thresholds, AI model selection, target search keywords, and email outreach templates.
                </p>
              </div>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <LinkedInConfigurator />
          <IndeedConfigurator />
          <HiristConfigurator />
          <NaukriConfigurator />
          <AIPromptConfigurator />
        </div>

        <TemplateConfigurator />

        <OffersTracker />


      </div>
    </main>
  );
}
