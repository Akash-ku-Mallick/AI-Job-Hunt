import React, { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { Sparkles, Github, Menu, X, ArrowRight } from 'lucide-react';
import LanguageSelector from '../common/LanguageSelector';

export const Navbar: React.FC = () => {
  const { t } = useTranslation();
  const [isScrolled, setIsScrolled] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    const handleScroll = () => {
      setIsScrolled(window.scrollY > 20);
    };
    window.addEventListener('scroll', handleScroll);
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  const navLinks = [
    { href: '#features', label: t('nav.features', 'Features') },
    { href: '#simulator', label: t('nav.simulator', 'Match Simulator') },
    { href: '#architecture', label: t('nav.architecture', 'Architecture') },
    { href: '#contributors', label: t('nav.contributors', 'Contributors') },
    { href: '#feedback', label: t('nav.feedback', 'Feedback') },
  ];

  const handleScrollTo = (e: React.MouseEvent<HTMLAnchorElement>, href: string) => {
    e.preventDefault();
    setMobileMenuOpen(false);
    const element = document.querySelector(href);
    if (element) {
      element.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  return (
    <header
      className={`fixed top-0 left-0 right-0 z-50 transition-all duration-300 ${
        isScrolled
          ? 'bg-dark-900/80 backdrop-blur-xl border-b border-white/[0.06] shadow-dark-sm py-3'
          : 'bg-transparent py-5'
      }`}
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex items-center justify-between">
        <a href="#" className="flex items-center gap-3 group">
          <div className="p-2.5 rounded-2xl bg-accent text-white shadow-glow-sm group-hover:shadow-glow-md transition-all">
            <Sparkles className="w-5 h-5" />
          </div>
          <div>
            <div className="font-black text-base sm:text-lg tracking-tight text-dark-50">
              AI-Job-Hunt<span className="text-accent">-Agent</span>
            </div>
            <div className="text-[10px] font-mono text-dark-300 leading-none">
              Autonomous Operations
            </div>
          </div>
        </a>

        <nav className="hidden md:flex items-center gap-7">
          {navLinks.map((link) => (
            <a
              key={link.href}
              href={link.href}
              onClick={(e) => handleScrollTo(e, link.href)}
              className="text-xs font-semibold text-dark-200 hover:text-accent transition-colors"
            >
              {link.label}
            </a>
          ))}
        </nav>

        <div className="hidden sm:flex items-center gap-3">
          <LanguageSelector />

          <a
            href="https://github.com/Akash-ku-Mallick/AI-Job-Hunt"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-xl border border-white/[0.08] bg-dark-800 hover:bg-dark-700 text-xs font-semibold text-dark-100 transition-all"
          >
            <Github className="w-3.5 h-3.5 text-dark-300" />
            <span>GitHub</span>
          </a>

          <a
            href="#simulator"
            onClick={(e) => handleScrollTo(e, '#simulator')}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-accent hover:bg-accent-hover active:bg-orange-700 text-white font-bold text-xs transition-all shadow-glow-sm hover:shadow-glow-md"
          >
            <span>{t('nav.getStarted', 'Try Demo')}</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </a>
        </div>

        <div className="flex sm:hidden items-center gap-2">
          <LanguageSelector compact />
          <button
            type="button"
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            className="p-2 rounded-xl bg-dark-800 border border-white/[0.06] text-dark-100"
            aria-label="Toggle Navigation Menu"
          >
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {mobileMenuOpen && (
        <div className="sm:hidden bg-dark-900/98 border-b border-white/[0.06] px-5 py-4 space-y-3 backdrop-blur-xl">
          {navLinks.map((link) => (
            <a
              key={link.href}
              href={link.href}
              onClick={(e) => handleScrollTo(e, link.href)}
              className="block text-sm font-semibold text-dark-200 hover:text-accent py-1.5"
            >
              {link.label}
            </a>
          ))}
          <div className="pt-3 border-t border-white/[0.06] flex items-center gap-3">
            <a
              href="https://github.com/Akash-ku-Mallick/AI-Job-Hunt"
              target="_blank"
              rel="noopener noreferrer"
              className="flex-1 text-center py-2.5 rounded-xl bg-dark-800 border border-white/[0.06] text-xs font-bold text-dark-100"
            >
              GitHub Repo
            </a>
            <a
              href="#simulator"
              onClick={(e) => handleScrollTo(e, '#simulator')}
              className="flex-1 text-center py-2.5 rounded-xl bg-accent text-white font-bold text-xs"
            >
              Try Demo
            </a>
          </div>
        </div>
      )}
    </header>
  );
};

export default Navbar;
