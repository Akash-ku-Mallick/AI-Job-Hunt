import LinkedInConfigurator from '@/components/ui/LinkedInConfigurator';
import IndeedConfigurator from '@/components/ui/IndeedConfigurator';
import HiristConfigurator from '@/components/ui/HiristConfigurator';
import NaukriConfigurator from '@/components/ui/NaukriConfigurator';
import WellfoundConfigurator from '@/components/ui/WellfoundConfigurator';
import TemplateConfigurator from '@/components/ui/TemplateConfigurator';
import AIPromptConfigurator from '@/components/ui/AIPromptConfigurator';
import OffersTracker from '@/components/ui/OffersTracker';
import WritingSamplesConfigurator from '@/components/ui/WritingSamplesConfigurator';
import { Settings2 } from 'lucide-react';
import PageHeader from '@/components/ui/PageHeader';

export default function ConfigsPage() {
  return (
    <main className="min-h-screen bg-slate-950 text-slate-100 font-sans antialiased">
      <PageHeader
        title="System & Search Configs"
        icon={Settings2}
        description="Configure evaluation thresholds, AI model selection, target search keywords, and email outreach templates."
      />
      <div className="p-4 sm:p-6 lg:p-8">
      <div className="max-w-7xl mx-auto space-y-6">

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
          <LinkedInConfigurator />
          <IndeedConfigurator />
          <HiristConfigurator />
          <NaukriConfigurator />
          <WellfoundConfigurator />
          <AIPromptConfigurator />
        </div>

        <WritingSamplesConfigurator />

        <TemplateConfigurator />

        <OffersTracker />


      </div>
      </div>
    </main>
  );
}
