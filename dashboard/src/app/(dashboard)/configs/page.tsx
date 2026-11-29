import LinkedInConfigurator from '@/components/ui/LinkedInConfigurator';
import IndeedConfigurator from '@/components/ui/IndeedConfigurator';
import HiristConfigurator from '@/components/ui/HiristConfigurator';
import NaukriConfigurator from '@/components/ui/NaukriConfigurator';
import WellfoundConfigurator from '@/components/ui/WellfoundConfigurator';
import GreenhouseConfigurator from '@/components/ui/GreenhouseConfigurator';
import TemplateConfigurator from '@/components/ui/TemplateConfigurator';
import AIPromptConfigurator from '@/components/ui/AIPromptConfigurator';
import OffersTracker from '@/components/ui/OffersTracker';
import WritingSamplesConfigurator from '@/components/ui/WritingSamplesConfigurator';
import PipelineVisualizerConfigurator from '@/components/ui/PipelineVisualizerConfigurator';
import { Settings2 } from 'lucide-react';
import PageHeader from '@/components/ui/PageHeader';

export default function ConfigsPage() {
  return (
    <main className="min-h-screen bg-[var(--background)] text-slate-100 font-sans antialiased">
      <PageHeader
        title="System configs"
        icon={Settings2}
        description="Evaluation thresholds, provider search targets, prompt definitions, and templates."
      />
      <div className="p-4 sm:p-6 lg:p-8">
      <div className="max-w-7xl mx-auto space-y-6">

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
          <LinkedInConfigurator />
          <IndeedConfigurator />
          <HiristConfigurator />
          <NaukriConfigurator />
          <WellfoundConfigurator />
          <GreenhouseConfigurator />
          <AIPromptConfigurator />
        </div>

        <PipelineVisualizerConfigurator />

        <WritingSamplesConfigurator />

        <TemplateConfigurator />

        <OffersTracker />


      </div>
      </div>
    </main>
  );
}
