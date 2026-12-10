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
      title: t('architecture.step2', '6-Portal & Intent Scraping'),
      description: t('architecture.step2Desc', 'Collects jobs across 6 boards and scrapes intent-based LinkedIn HR SmartLists.'),
      tool: '6 boards & intent',
    },
    {
      icon: Cpu,
      title: t('architecture.step3', 'AI Engine Failover Queue'),
      description: t('architecture.step3Desc', 'Routes Groq, OpenRouter & Ollama to score fit, tailor CVs, and draft subjects.'),
      tool: 'Queue & credits',
    },
    {
      icon: FileCheck2,
      title: t('architecture.step4', 'Dual Compiler & Outreach'),
      description: t('architecture.step4Desc', 'Generates PDF & Word resumes and schedules multi-step outreach campaigns.'),
      tool: 'reportlab & docx',
    },
    {
      icon: MailSearch,
      title: t('architecture.step5', 'Watcher, Reports & Push'),
      description: t('architecture.step5Desc', 'Tracks Message-ID replies, builds HTML reports, and sends Quick Tunnel / FCM alerts.'),
      tool: 'IMAP, tunnel & FCM',
    },
  ];

  return (
    <section id="architecture" className="py-20 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto relative z-10">
      <SectionHeading
        tag={t('architecture.tag', 'Under the hood')}
        heading={t('architecture.heading', 'Resilient Batch Processing Pipeline')}
        subheading={t(
          'architecture.subheading',
          'How AI-Job-Hunt-Agent takes you from a single master PDF to hundreds of tailored applications.'
        )}
      />

      <div className="flex flex-col lg:flex-row items-stretch gap-3">
        {steps.map((step, idx) => (
          <React.Fragment key={step.tool}>
            <PipelineStep
              stepNumber={idx + 1}
              icon={step.icon}
              title={step.title}
              description={step.description}
              tool={step.tool}
              isLast={idx === steps.length - 1}
            />
            {idx < steps.length - 1 && (
              <div className="hidden lg:flex items-center text-dark-400 shrink-0" aria-hidden="true">
                <ArrowRight className="w-4 h-4" strokeWidth={1.75} />
              </div>
            )}
          </React.Fragment>
        ))}
      </div>

      <div className="mt-8 p-6 rounded-xl bg-[#111114] border border-white/[0.08] shadow-dark-sm flex flex-col sm:flex-row items-start sm:items-center justify-between text-left gap-4">
        <div>
          <div className="text-xs font-mono font-medium text-accent-light mb-1">
            Idempotency, failover &amp; credit conservation
          </div>
          <p className="text-sm text-dark-200 max-w-3xl leading-relaxed">
            The orchestrator skips already-processed roles and automatically fails over across your Groq, OpenRouter, and local Ollama queue on 429 limits while logging per-user spend.
          </p>
        </div>
        <div className="text-xs font-mono font-medium px-3 py-1.5 rounded-md bg-accent/10 text-accent-light border border-accent/20 whitespace-nowrap shrink-0">
          Deterministic caching
        </div>
      </div>
    </section>
  );
};

export default ArchitectureSection;
