import React from 'react';
import { useTranslation } from 'react-i18next';
import { FileSearch, Globe2, Cpu, FileCheck2, MailSearch, ArrowRight } from 'lucide-react';
import SectionHeading from '../common/SectionHeading';
import PipelineStep from './PipelineStep';

export const ArchitectureSection: React.FC = () => {
  const { t } = useTranslation();

  const steps = [
    {
      icon: FileSearch,
      title: t('architecture.step1', 'Master CV Ingestion'),
      description: t('architecture.step1Desc', 'pypdf extracts raw text from your single master resume.'),
      tool: 'pypdf',
    },
    {
      icon: Globe2,
      title: t('architecture.step2', 'Scraping & Job Parsing'),
      description: t('architecture.step2Desc', 'Collects structured role details from LinkedIn, Indeed, and portals.'),
      tool: 'browser-act',
    },
    {
      icon: Cpu,
      title: t('architecture.step3', 'Groq / Ollama Evaluation'),
      description: t('architecture.step3Desc', 'Scores match, writes tailored bullets, and drafts cover letters.'),
      tool: 'Llama 3.2',
    },
    {
      icon: FileCheck2,
      title: t('architecture.step4', 'Dual Compiler Engine'),
      description: t('architecture.step4Desc', 'Generates styled PDF and Word files under clean folder structures.'),
      tool: 'reportlab & docx',
    },
    {
      icon: MailSearch,
      title: t('architecture.step5', 'Recruiter Watcher & Sheets'),
      description: t('architecture.step5Desc', 'Logs tracking data to Google Sheets and listens for interview emails.'),
      tool: 'IMAP & Sheets API',
    },
  ];

  return (
    <section id="architecture" className="py-24 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto relative z-10">
      <SectionHeading
        tag={t('architecture.tag', 'Under The Hood')}
        heading={t('architecture.heading', 'Resilient Batch Processing Pipeline')}
        subheading={t(
          'architecture.subheading',
          'How AI-Job-Hunt-Agent takes you from a single master PDF to hundreds of tailored applications.'
        )}
      />

      <div className="flex flex-col lg:flex-row items-stretch gap-4 relative reveal-stagger">
        {steps.map((step, idx) => (
          <React.Fragment key={idx}>
            <PipelineStep
              stepNumber={idx + 1}
              icon={step.icon}
              title={step.title}
              description={step.description}
              tool={step.tool}
              isLast={idx === steps.length - 1}
              index={idx}
            />
            {idx < steps.length - 1 && (
              <div className="hidden lg:flex items-center text-accent/40">
                <ArrowRight className="w-5 h-5" />
              </div>
            )}
          </React.Fragment>
        ))}
      </div>

      <div className="reveal mt-12 p-6 rounded-3xl bg-dark-800 border border-white/[0.06] shadow-dark-sm flex flex-col sm:flex-row items-center justify-between text-left gap-4">
        <div>
          <div className="text-xs font-mono uppercase font-bold text-accent mb-1">Idempotency & Token Conservation</div>
          <p className="text-xs text-dark-300 max-w-3xl">
            The orchestrator automatically skips already-processed roles where outputs exist, saving Groq/Ollama tokens and preventing duplicate submissions.
          </p>
        </div>
        <div className="text-xs font-mono font-bold px-3.5 py-1.5 rounded-full bg-accent/10 text-accent border border-accent/20 whitespace-nowrap">
          Deterministic Caching
        </div>
      </div>
    </section>
  );
};

export default ArchitectureSection;
