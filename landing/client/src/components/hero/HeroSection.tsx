import React from 'react';
import { useTranslation } from 'react-i18next';
import { Sparkles, ArrowRight, Users, Star } from 'lucide-react';
import HeroTerminal from './HeroTerminal';
import MetricBadges from './MetricBadges';
import { BronzeActionCards } from '../common/VisualCards';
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
    <section className="relative pt-32 pb-20 px-4 sm:px-6 lg:px-8 text-center overflow-hidden">
      {/* Background Ambient Warm Glow */}
      <div className="absolute top-1/4 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[700px] h-[400px] bg-[#eac5ae]/40 rounded-full blur-[130px] pointer-events-none" />
      <div className="absolute top-1/3 right-1/4 w-[350px] h-[300px] bg-[#dfa886]/30 rounded-full blur-[100px] pointer-events-none" />

      <div className="max-w-5xl mx-auto relative z-10">
        {/* Top Feature Pill */}
        <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-[#f4e2d7] border border-[#eac5ae] shadow-bronze-sm mb-6">
          <Sparkles className="w-3.5 h-3.5 text-[#c96e36]" />
          <span className="text-xs font-mono font-bold text-[#794220]">
            {t('hero.badge', 'Autonomous AI Career Operations')}
          </span>
          <span className="flex h-1.5 w-1.5 relative">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#c96e36] opacity-75" />
            <span className="relative inline-flex rounded-full h-1.5 w-1.5 bg-[#c96e36]" />
          </span>
        </div>

        {/* Main Headline with Gradient */}
        <h1 className="text-4xl sm:text-6xl lg:text-7xl font-black tracking-tight text-[#28160b] mb-6 leading-[1.1]">
          {t('hero.titlePrefix', 'Supercharge Your Job Search with')}{' '}
          <span className="text-transparent bg-clip-text bg-gradient-to-r from-[#c96e36] via-[#d48b5e] to-[#794220]">
            {t('hero.titleHighlight', 'Zero-Hallucination AI')}
          </span>
        </h1>

        {/* Subtitle */}
        <p className="max-w-3xl mx-auto text-base sm:text-lg text-[#794220] mb-8 leading-relaxed font-normal">
          {t(
            'hero.subtitle',
            'An autonomous open-source agent that extracts your master CV, tailors resumes with 100% factual accuracy, compiles print-ready PDFs & Word docs, and tracks recruiter communications.'
          )}
        </p>

        {/* Button Matrix Matching Reference Design (Primary, Secondary, Tertiary) */}
        <div className="flex flex-wrap items-center justify-center gap-3.5 mb-12">
          {/* Primary Pill Button */}
          <button
            type="button"
            onClick={() => handleScrollTo('simulator')}
            className="inline-flex items-center justify-center gap-2 px-7 py-3 rounded-full bg-[#c96e36] text-white font-bold text-sm shadow-bronze-md hover:bg-[#a1582b] active:bg-[#794220] transition-all"
          >
            <span>{t('hero.ctaPrimary', 'Explore Live Simulator')}</span>
            <ArrowRight className="w-4 h-4" />
          </button>

          {/* Secondary Pill Button */}
          <button
            type="button"
            onClick={() => handleScrollTo('contributors')}
            className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-full bg-[#f4e2d7] hover:bg-[#eac5ae] active:bg-[#dfa886] text-[#512c15] font-semibold text-sm transition-all shadow-sm"
          >
            <Users className="w-4 h-4 text-[#794220]" />
            <span>{t('hero.ctaSecondary', 'View Contributors')}</span>
          </button>

          {/* Tertiary Outlined Pill Button */}
          <a
            href="https://github.com/Akash-ku-Mallick/AI-Job-Hunt"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-full border border-[#dfa886] hover:border-[#c96e36] text-[#794220] hover:text-[#28160b] font-semibold text-sm transition-all"
          >
            <Star className="w-4 h-4 text-[#c96e36]" />
            <span>Star on GitHub</span>
          </a>
        </div>

        {/* Reference Image Action Cards Trio */}
        <BronzeActionCards />

        {/* Live Terminal Simulation with Candidate Illustration */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center my-10">
          <div className="lg:col-span-8">
            <HeroTerminal />
          </div>
          <div className="lg:col-span-4 bg-[#faf1eb] p-6 rounded-3xl border border-[#eac5ae] shadow-bronze-sm flex flex-col items-center justify-center">
            <CandidateStudyIllustration className="w-full max-w-[240px] h-auto mb-3" />
            <div className="text-xs font-bold text-[#28160b]">Autonomous Agent at Work</div>
            <div className="text-[11px] text-[#794220] font-mono">Tailoring CV & Listening on IMAP</div>
          </div>
        </div>

        {/* Metrics Bar */}
        <MetricBadges />
      </div>
    </section>
  );
};

export default HeroSection;
