import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { GitPullRequest, RefreshCw, ArrowUpRight } from 'lucide-react';
import SectionHeading from '../common/SectionHeading';
import ContributorCard from './ContributorCard';
import BrandLogoLoader from '../common/BrandLogoLoader';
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
  const { data: serverContributors, isLoading, isFetching, refetch } = useGetContributorsQuery();

  const hasLiveData = Boolean(serverContributors && serverContributors.length > 0);
  const contributors = hasLiveData ? serverContributors! : FALLBACK_CONTRIBUTORS;

  const filteredContributors = contributors.filter((c) => {
    if (filter === 'maintainers') return c.badges.includes('Maintainer') || c.badges.includes('Core');
    if (filter === 'community') return c.badges.includes('Community');
    return true;
  });

  return (
    <section id="contributors" className="py-20 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto relative z-10">
      <SectionHeading
        tag={t('contributors.tag', 'Community')}
        heading={t('contributors.heading', 'Built by Maintainers & Contributors')}
        subheading={t(
          'contributors.subheading',
          'Thank you to everyone contributing to this source-available personal career automation platform.'
        )}
      />

      <div className="flex flex-col sm:flex-row items-center justify-between gap-4 mb-8">
        <div
          role="group"
          aria-label="Filter contributors"
          className="inline-flex items-center gap-1 p-1 rounded-xl bg-[#111114] border border-white/[0.08]"
        >
          {(['all', 'maintainers', 'community'] as const).map((f) => (
            <button
              key={f}
              type="button"
              aria-pressed={filter === f}
              onClick={() => setFilter(f)}
              className={`ui-btn px-3.5 py-2 min-h-[36px] rounded-lg text-xs font-mono font-medium cursor-pointer ${
                filter === f
                  ? 'bg-accent text-white'
                  : 'text-dark-200 hover:text-dark-50 hover:bg-dark-800'
              }`}
            >
              {f === 'all'
                ? t('contributors.allFilter', 'All')
                : f === 'maintainers'
                ? t('contributors.coreFilter', 'Core Maintainers')
                : t('contributors.docsFilter', 'Docs & Support')}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2.5 text-xs font-mono text-dark-300">
          <span
            className={`inline-block h-2 w-2 rounded-full ${
              hasLiveData ? 'bg-emerald-400' : 'bg-dark-400'
            }`}
            aria-hidden="true"
          />
          <span>{hasLiveData ? 'Live roster synced' : 'Snapshot roster'}</span>
          <button
            type="button"
            onClick={() => refetch()}
            aria-label="Refresh contributors"
            className="ui-btn inline-flex items-center justify-center w-9 h-9 rounded-lg bg-[#111114] hover:bg-dark-800 border border-white/[0.08] text-dark-200 hover:text-dark-50 cursor-pointer"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${isFetching ? 'motion-safe:animate-spin' : ''}`}
              strokeWidth={1.75}
            />
          </button>
        </div>
      </div>

      {isLoading ? (
        <div className="py-12 flex justify-center">
          <BrandLogoLoader size="md" label="Loading contributors..." />
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {filteredContributors.map((c) => (
            <ContributorCard key={c.id} contributor={c} />
          ))}
        </div>
      )}

      <div className="mt-10 p-6 sm:p-8 rounded-2xl bg-[#111114] border border-white/[0.08] shadow-dark-sm flex flex-col sm:flex-row items-start sm:items-center justify-between text-left gap-6">
        <div className="space-y-1.5">
          <div className="flex items-center gap-2 text-xs font-mono font-medium text-accent-light">
            <GitPullRequest className="w-4 h-4" strokeWidth={1.75} />
            <span>Contribute to AI-Job-Hunt-Agent</span>
          </div>
          <h3 className="text-lg font-semibold text-dark-50">
            Want to build portal scrapers, improve queues, or add locales?
          </h3>
          <p className="text-sm text-dark-200 max-w-xl font-normal leading-relaxed">
            Open-source contributions are welcome. Review open issues or submit a pull request on GitHub.
          </p>
        </div>

        <a
          href="https://github.com/Akash-ku-Mallick/AI-Job-Hunt"
          target="_blank"
          rel="noopener noreferrer"
          className="ui-btn ui-btn-lift inline-flex items-center gap-2 px-5 py-2.5 min-h-[44px] rounded-lg bg-accent hover:bg-accent-hover text-white text-xs font-semibold whitespace-nowrap shadow-[inset_0_1px_0_rgba(255,255,255,0.16)]"
        >
          <span>Open GitHub PR</span>
          <ArrowUpRight className="w-4 h-4" strokeWidth={1.75} />
        </a>
      </div>
    </section>
  );
};

export default ContributorsSection;
