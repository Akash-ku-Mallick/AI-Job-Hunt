import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { GitPullRequest, Sparkles, RefreshCw } from 'lucide-react';
import SectionHeading from '../common/SectionHeading';
import ContributorCard from './ContributorCard';
import ContributorSkeleton from './ContributorSkeleton';
import { useGetContributorsQuery, Contributor } from '../../store/api/generatedApi';

const FALLBACK_CONTRIBUTORS: Contributor[] = [
  {
    id: 'akash-mallick',
    name: 'Akash Kumar Mallick',
    role: 'Lead Architect & Maintainer',
    avatar: 'https://github.com/Akash-ku-Mallick.png',
    github: 'https://github.com/Akash-ku-Mallick',
    contributions: ['Core Orchestrator', 'Dashboard', 'Portal Signup Bot', 'Email Watcher'],
    badges: ['Maintainer', 'Architecture', 'Fullstack'],
    commits: 48,
  },
  {
    id: 'hassan-mahmood',
    name: 'Hassan Mahmood',
    role: 'Core Contributor & AI Pipeline',
    avatar: 'https://github.com/ai-with-hassan.png',
    github: 'https://github.com/ai-with-hassan',
    contributions: ['Groq LLM Engine', 'Document Generation', 'Prompt Engineering'],
    badges: ['AI / LLM', 'Core', 'Prompts'],
    commits: 24,
  },
  {
    id: 'open-source-community',
    name: 'Open Source Contributors',
    role: 'Community & Ecosystem',
    avatar: 'https://github.com/github.png',
    github: 'https://github.com/Akash-ku-Mallick/AI-Job-Hunt',
    contributions: ['Portal Scrapers', 'Translations (EN/HI/OR)', 'Bug Fixes', 'Documentation'],
    badges: ['Community', 'i18n', 'Docs'],
    commits: 12,
  },
];

export const ContributorsSection: React.FC = () => {
  const { t } = useTranslation();
  const [filter, setFilter] = useState<'all' | 'maintainers' | 'community'>('all');
  const { data: serverContributors, isLoading, refetch } = useGetContributorsQuery();

  const contributors = serverContributors && serverContributors.length > 0
    ? serverContributors
    : FALLBACK_CONTRIBUTORS;

  const filteredContributors = contributors.filter((c) => {
    if (filter === 'maintainers') return c.badges.includes('Maintainer') || c.badges.includes('Core');
    if (filter === 'community') return c.badges.includes('Community');
    return true;
  });

  return (
    <section id="contributors" className="py-24 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto relative z-10">
      <SectionHeading
        tag={t('contributors.tag', 'Community')}
        heading={t('contributors.heading', 'Built by Maintainers & Contributors')}
        subheading={t(
          'contributors.subheading',
          'Thank you to the developers making open-source career automation accessible to all.'
        )}
      />

      <div className="reveal flex flex-col sm:flex-row items-center justify-between gap-4 mb-10">
        <div className="flex items-center gap-1.5 p-1.5 rounded-2xl bg-dark-800 border border-white/[0.06] shadow-sm">
          {(['all', 'maintainers', 'community'] as const).map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => setFilter(f)}
              className={`px-4 py-2 rounded-xl text-xs font-mono font-bold transition-all ${
                filter === f
                  ? 'bg-accent text-white shadow-glow-sm'
                  : 'text-dark-300 hover:text-dark-50'
              }`}
            >
              {f === 'all'
                ? t('contributors.allFilter', 'All Contributors')
                : f === 'maintainers'
                ? t('contributors.coreFilter', 'Core Maintainers')
                : t('contributors.docsFilter', 'Community & Docs')}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2 text-[11px] font-mono font-semibold text-dark-400">
          <span className="flex h-2.5 w-2.5 relative">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-accent opacity-75" />
            <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-accent" />
          </span>
          <span>RTK Query Connected</span>
          <button
            type="button"
            onClick={() => refetch()}
            className="p-1 rounded text-dark-400 hover:text-accent"
            title="Refresh Contributors"
          >
            <RefreshCw className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {isLoading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          <ContributorSkeleton />
          <ContributorSkeleton />
          <ContributorSkeleton />
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 reveal-stagger">
          {filteredContributors.map((c, idx) => (
            <ContributorCard key={c.id} contributor={c} index={idx} />
          ))}
        </div>
      )}

      <div className="reveal mt-14 p-8 sm:p-10 rounded-3xl bg-dark-800 border border-white/[0.06] shadow-dark-md flex flex-col sm:flex-row items-center justify-between text-left gap-6">
        <div className="space-y-1.5">
          <div className="flex items-center gap-2 text-xs font-mono font-bold uppercase text-accent">
            <GitPullRequest className="w-4 h-4" />
            <span>Contribute to AI-Job-Hunt-Agent</span>
          </div>
          <h4 className="text-lg font-black text-dark-50">
            Want to build portals, improve scrapers, or add languages?
          </h4>
          <p className="text-xs text-dark-300 max-w-xl font-normal leading-relaxed">
            We welcome open-source contributions! Check out our open issues or submit a pull request.
          </p>
        </div>

        <a
          href="https://github.com/Akash-ku-Mallick/AI-Job-Hunt"
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-2 px-6 py-3 rounded-full bg-accent text-white text-xs font-bold hover:bg-accent-hover transition-all whitespace-nowrap shadow-glow-sm hover:shadow-glow-md"
        >
          <Sparkles className="w-4 h-4 text-white" />
          <span>Open GitHub PR</span>
        </a>
      </div>
    </section>
  );
};

export default ContributorsSection;
