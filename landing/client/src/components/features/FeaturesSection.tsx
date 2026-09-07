import React from 'react';
import { useTranslation } from 'react-i18next';
import { ShieldCheck, FileCheck, Bot, MailCheck, Database, LayoutDashboard } from 'lucide-react';
import SectionHeading from '../common/SectionHeading';
import FeatureCard from './FeatureCard';
import { GradientHandbookCard, ActivityCalendarWidget } from '../common/VisualCards';

export const FeaturesSection: React.FC = () => {
  const { t } = useTranslation();

  const featuresList = [
    {
      icon: ShieldCheck,
      title: t('features.f1Title', 'Factual ATS Tailoring'),
      description: t(
        'features.f1Desc',
        'Groq & Ollama LLMs strictly reorder and align genuine candidate achievements with target job keywords without hallucinating false credentials.'
      ),
      tag: 'ANTI-HALLUCINATION',
    },
    {
      icon: FileCheck,
      title: t('features.f2Title', 'Multi-Format Synthesis'),
      description: t(
        'features.f2Desc',
        'Compiles print-ready PDFs with reportlab and fully editable Microsoft Word documents with python-docx in parallel.'
      ),
      tag: 'PDF & DOCX',
    },
    {
      icon: Bot,
      title: t('features.f3Title', 'Autonomous Portal Bot'),
      description: t(
        'features.f3Desc',
        'Headless browser automation using browser-act CLI to streamline multi-portal candidate registrations and applications.'
      ),
      tag: 'BROWSER-ACT',
    },
    {
      icon: MailCheck,
      title: t('features.f4Title', 'Recruiter Email Watcher'),
      description: t(
        'features.f4Desc',
        'Background IMAP listener that classifies recruiter inquiries, identifies interview invites, and verifies SMTP addresses.'
      ),
      tag: 'IMAP & SMTP',
    },
    {
      icon: Database,
      title: t('features.f5Title', 'Dual-Sync Persistence'),
      description: t(
        'features.f5Desc',
        'Automatically synchronizes real-time metrics, match scores, and interview prep topics with Google Sheets and MongoDB.'
      ),
      tag: 'SHEETS & MONGO',
    },
    {
      icon: LayoutDashboard,
      title: t('features.f6Title', 'Operations Dashboard'),
      description: t(
        'features.f6Desc',
        'Full-stack monitoring console for scraper configuration, pipeline triggers, and recruiter outreach management.'
      ),
      tag: 'COMMAND CENTER',
    },
  ];

  return (
    <section id="features" className="py-24 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto relative z-10">
      <SectionHeading
        tag={t('features.tag', 'Capabilities')}
        heading={t('features.heading', 'Engineered for Serious Job Hunters')}
        subheading={t(
          'features.subheading',
          'From raw JD parsing to automated document synthesis and inbound recruiter listening.'
        )}
      />

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 mb-12">
        {featuresList.map((item, idx) => (
          <FeatureCard
            key={idx}
            icon={item.icon}
            title={item.title}
            description={item.description}
            tag={item.tag}
          />
        ))}
      </div>

      {/* Visual Handbook & Activity Calendar Showcase matching the reference photo */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-stretch">
        <div className="md:col-span-7">
          <GradientHandbookCard />
        </div>
        <div className="md:col-span-5">
          <ActivityCalendarWidget />
        </div>
      </div>
    </section>
  );
};

export default FeaturesSection;
