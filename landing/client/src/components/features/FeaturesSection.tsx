import React from 'react';
import { useTranslation } from 'react-i18next';
import {
  ShieldCheck,
  FileCheck,
  Globe,
  MailCheck,
  Cpu,
  LayoutDashboard,
  FileBarChart2,
  BellRing,
  Terminal,
} from 'lucide-react';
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
        'Groq, OpenRouter & Ollama LLMs align genuine candidate achievements with target job keywords without hallucinating credentials.'
      ),
      tag: 'Anti-hallucination',
    },
    {
      icon: FileCheck,
      title: t('features.f2Title', 'CV Synthesis & Subject Gen'),
      description: t(
        'features.f2Desc',
        'Compiles print-ready PDF & editable Word CVs while generating and selecting high-converting outreach subject variants.'
      ),
      tag: 'PDF, DOCX & email',
    },
    {
      icon: Globe,
      title: t('features.f3Title', '6-Board Scrapers & SmartLists'),
      description: t(
        'features.f3Desc',
        'Scrapes LinkedIn, Indeed, Hirist, Naukri, Wellfound & MyGreenhouse alongside intent-driven LinkedIn HR SmartLists.'
      ),
      tag: 'Scrapers & intent',
    },
    {
      icon: MailCheck,
      title: t('features.f4Title', 'Message-ID Email Watcher'),
      description: t(
        'features.f4Desc',
        'Privacy-scoped IMAP watcher that tracks only verified outbound threads, scores engagement, and flags silent bounces.'
      ),
      tag: 'Privacy-scoped IMAP',
    },
    {
      icon: Cpu,
      title: t('features.f5Title', 'Global AI Queue & Credits'),
      description: t(
        'features.f5Desc',
        'Manage one sidebar priority queue across Groq, OpenRouter & Ollama with 429 failover, free badges, and 30-day usage ledgers.'
      ),
      tag: 'Multi-provider AI',
    },
    {
      icon: LayoutDashboard,
      title: t('features.f6Title', 'Operations & Admin Console'),
      description: t(
        'features.f6Desc',
        'Lazy-tabbed /configs & /profile workspaces, /agencies outreach hub, 2D campus visualizer, and role-based admin.* portal.'
      ),
      tag: 'Next.js + admin.*',
    },
    {
      icon: FileBarChart2,
      title: t('features.f7Title', 'HTML Reports & Quick Tunnel'),
      description: t(
        'features.f7Desc',
        'Generates self-contained HTML run dashboards served on 127.0.0.1 and exposed on demand via token-gated Cloudflare Quick Tunnels.'
      ),
      tag: 'Cloudflared',
    },
    {
      icon: BellRing,
      title: t('features.f8Title', 'FCM Web Push & Telegram'),
      description: t(
        'features.f8Desc',
        'Streams instant pipeline completion alerts to desktop/mobile browsers via Firebase HTTP v1 push and Telegram inline actions.'
      ),
      tag: 'FCM & Telegram',
    },
    {
      icon: Terminal,
      title: t('features.f9Title', 'MCP Server & Sentiment'),
      description: t(
        'features.f9Desc',
        'Exposes job-hunt-agent MCP tools to AI coding assistants while publishing k-anonymity hiring pulse snapshots.'
      ),
      tag: 'MCP + analytics',
    },
  ];

  return (
    <section id="features" className="py-20 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto relative z-10">
      <SectionHeading
        tag={t('features.tag', 'Capabilities')}
        heading={t('features.heading', 'Engineered for Serious Job Hunters')}
        subheading={t(
          'features.subheading',
          'From multi-portal scraping and sidebar AI queue routing to outreach, HTML run reports, and FCM push.'
        )}
      />

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5 mb-10">
        {featuresList.map((item) => (
          <FeatureCard
            key={item.tag}
            icon={item.icon}
            title={item.title}
            description={item.description}
            tag={item.tag}
          />
        ))}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-stretch">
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
