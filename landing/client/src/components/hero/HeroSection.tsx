import React, { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { Sparkles, ArrowRight, Users, Star } from 'lucide-react';
import HeroTerminal from './HeroTerminal';
import MetricBadges from './MetricBadges';
import { BronzeActionCards } from '../common/VisualCards';
import { CandidateStudyIllustration } from '../common/Illustrations';

const ROTATING_WORDS = ['Zero-Hallucination', 'Autonomous', 'Open-Source', 'Factual'];

export const HeroSection: React.FC = () => {
  const { t } = useTranslation();
  const [wordIndex, setWordIndex] = useState(0);

  useEffect(() => {
    const timer = setInterval(() => {
      setWordIndex((prev) => (prev + 1) % ROTATING_WORDS.length);
    }, 2500);
    return () => clearInterval(timer);
  }, []);

  const handleScrollTo = (id: string) => {
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth' });
    }
  };

  return (
    <section className="relative pt-32 pb-20 px-4 sm:px-6 lg:px-8 text-center overflow-hidden">
      {/* Radial gradient glow behind hero */}
      <div className="absolute top-0 left-1/2 -translate-x-1/2 w-[900px] h-[600px] bg-gradient-radial from-accent/8 via-transparent to-transparent rounded-full blur-[100px] pointer-events-none" />
      <div className="absolute top-1/3 right-1/4 w-[350px] h-[300px] bg-cyan/5 rounded-full blur-[120px] pointer-events-none" />

      <div className="max-w-5xl mx-auto relative z-10">
        {/* Top Feature Pill */}
        <div className="reveal inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-accent/10 border border-accent/20 shadow-glow-sm mb-6">
          <Sparkles className="w-3.5 h-3.5 text-accent" />
          <span className="text-xs font-mono font-bold text-accent">
            {t('hero.badge', 'Autonomous AI Career Operations')}
          </span>
          <span className="flex h-1.5 w-1.5 relative">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-accent opacity-75" />
            <span className="relative inline-flex rounded-full h-1.5 w-1.5 bg-accent" />
          </span>
        </div>

        {/* Main Headline with Rotating Word */}
        <h1 className="reveal text-4xl sm:text-6xl lg:text-7xl font-black tracking-tight text-dark-50 mb-6 leading-[1.1]">
          {t('hero.titlePrefix', 'Supercharge Your Job Search with')}{' '}
          <span className="text-gradient-accent inline-block transition-all duration-500" key={wordIndex}>
            {ROTATING_WORDS[wordIndex]}
          </span>
          {' '}AI
        </h1>

        {/* Subtitle */}
        <p className="reveal max-w-3xl mx-auto text-base sm:text-lg text-dark-300 mb-8 leading-relaxed font-normal">
          {t(
            'hero.subtitle',
            'An autonomous open-source agent that extracts your master CV, tailors resumes with 100% factual accuracy, compiles print-ready PDFs & Word docs, and tracks recruiter communications.'
          )}
        </p>

        {/* Button Matrix */}
        <div className="reveal flex flex-wrap items-center justify-center gap-3.5 mb-12">
          <button
            type="button"
            onClick={() => handleScrollTo('simulator')}
            className="inline-flex items-center justify-center gap-2 px-7 py-3 rounded-full bg-accent text-white font-bold text-sm shadow-glow-md hover:bg-accent-hover hover:shadow-glow-lg active:bg-orange-700 transition-all"
          >
            <span>{t('hero.ctaPrimary', 'Explore Live Simulator')}</span>
            <ArrowRight className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => handleScrollTo('contributors')}
            className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-full bg-dark-800 hover:bg-dark-700 border border-white/[0.08] hover:border-white/[0.12] text-dark-100 font-semibold text-sm transition-all shadow-sm"
          >
            <Users className="w-4 h-4 text-dark-300" />
            <span>{t('hero.ctaSecondary', 'View Contributors')}</span>
          </button>

          <a
            href="https://github.com/Akash-ku-Mallick/AI-Job-Hunt"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-full border border-white/[0.08] hover:border-accent/30 text-dark-200 hover:text-accent font-semibold text-sm transition-all"
          >
            <Star className="w-4 h-4 text-accent" />
            <span>Star on GitHub</span>
          </a>
        </div>

        {/* Action Cards */}
        <div className="reveal-scale">
          <BronzeActionCards />
        </div>

        {/* Terminal + Illustration */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center my-10">
          <div className="lg:col-span-8 reveal-left">
            <HeroTerminal />
          </div>
          <div className="lg:col-span-4 reveal-right bg-dark-800 p-6 rounded-3xl border border-white/[0.06] shadow-dark-sm flex flex-col items-center justify-center">
            <CandidateStudyIllustration className="w-full max-w-[240px] h-auto mb-3" />
            <div className="text-xs font-bold text-dark-50">Autonomous Agent at Work</div>
            <div className="text-[11px] text-dark-300 font-mono">Tailoring CV & Listening on IMAP</div>
          </div>
        </div>

        <MetricBadges />
      </div>
    </section>
  );
};

export default HeroSection;
