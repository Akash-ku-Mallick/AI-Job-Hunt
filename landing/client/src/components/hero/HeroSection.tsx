import React from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowRight, Users } from 'lucide-react';
import HeroTerminal from './HeroTerminal';
import HeroPipelineFlow from './HeroPipelineFlow';
import MetricBadges from './MetricBadges';
import { CandidateStudyIllustration } from '../common/Illustrations';

export const HeroSection: React.FC = () => {
  const { t } = useTranslation();

  const handleScrollTo = (id: string) => {
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth' });
    }
  };

  return (
    <section className="relative pt-28 sm:pt-32 pb-16 px-4 sm:px-6 lg:px-8 text-center">
      <div className="max-w-6xl mx-auto relative z-10">
        {/* Category-first Headline (Lead) */}
        <h1 className="hero-enter-lead max-w-4xl mx-auto text-4xl sm:text-5xl lg:text-6xl font-semibold tracking-[-0.025em] text-dark-50 mb-5 leading-[1.08]">
          {t('hero.titlePrefix', 'Autonomous job search with')}{' '}
          <span className="text-accent">
            {t('hero.titleHighlight', 'Zero-Hallucination AI')}
          </span>
        </h1>

        {/* Support Subtitle */}
        <p className="hero-enter-support max-w-2xl mx-auto text-base sm:text-lg text-dark-200 mb-8 leading-relaxed font-normal">
          {t(
            'hero.subtitle',
            'A source-available autonomous career platform that extracts your master CV, routes Groq, OpenRouter & Ollama models via a unified priority queue, compiles PDF & Word docs, automates outreach, and publishes live HTML run reports.'
          )}
        </p>

        {/* Primary & Secondary Actions */}
        <div className="hero-enter-actions flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-3 mb-10 max-w-md sm:max-w-none mx-auto">
          <button
            type="button"
            onClick={() => handleScrollTo('simulator')}
            className="ui-btn ui-btn-lift inline-flex items-center justify-center gap-2 px-6 py-3 min-h-[44px] rounded-lg bg-accent hover:bg-accent-hover text-white font-semibold text-sm shadow-[inset_0_1px_0_rgba(255,255,255,0.16)] cursor-pointer"
          >
            <span>{t('hero.ctaPrimary', 'Try Match Simulator')}</span>
            <ArrowRight className="w-4 h-4" strokeWidth={1.75} />
          </button>

          <button
            type="button"
            onClick={() => handleScrollTo('contributors')}
            className="ui-btn inline-flex items-center justify-center gap-2 px-5 py-3 min-h-[44px] rounded-lg bg-dark-800 hover:bg-dark-700 border border-white/[0.08] hover:border-white/[0.14] text-dark-100 font-medium text-sm cursor-pointer"
          >
            <Users className="w-4 h-4 text-dark-200" strokeWidth={1.75} />
            <span>{t('hero.ctaSecondary', 'View Contributors')}</span>
          </button>
        </div>

        {/* Interactive Pipeline Walkthrough (Hero Visual Moment) */}
        <div className="hero-enter-visual">
          <HeroPipelineFlow />
        </div>

        {/* Runtime Terminal + Architecture Overview */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch my-10">
          <div className="lg:col-span-8">
            <HeroTerminal />
          </div>
          <div className="lg:col-span-4 bg-[#111114] p-6 rounded-2xl border border-white/[0.08] shadow-dark-sm flex flex-col items-center justify-center text-center">
            <CandidateStudyIllustration className="w-full max-w-[220px] h-auto mb-4" />
            <div className="text-sm font-semibold text-dark-50">Autonomous pipeline worker</div>
            <div className="text-xs text-dark-300 font-mono mt-1">
              AI queue, CV tailoring &amp; IMAP watcher
            </div>
          </div>
        </div>

        <MetricBadges />
      </div>
    </section>
  );
};

export default HeroSection;
