import React, { useState, useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Github, Menu, X, ArrowRight } from 'lucide-react';
import LanguageSelector from '../common/LanguageSelector';

export const Navbar: React.FC = () => {
  const { t } = useTranslation();
  const [isScrolled, setIsScrolled] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const menuButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const handleScroll = () => {
      setIsScrolled(window.scrollY > 20);
    };
    handleScroll();
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMobileMenuOpen(false);
        menuButtonRef.current?.focus();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [mobileMenuOpen]);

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
      className={`fixed top-0 left-0 right-0 z-50 h-16 border-b transition-[background-color,border-color] duration-150 ease-out ${
        isScrolled
          ? 'bg-dark-900/95 backdrop-blur-md border-white/[0.08]'
          : 'bg-dark-900/75 backdrop-blur-sm border-transparent'
      }`}
    >
      <div className="max-w-7xl h-full mx-auto px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
        <a href="#" className="flex items-center gap-3 min-h-[44px] py-1 rounded-lg">
          <img
            src="/logo.svg"
            alt="AI Job Hunt Agent logo"
            className="w-8 h-8 rounded-lg border border-white/[0.08] shrink-0"
          />
          <div>
            <div className="font-semibold text-sm sm:text-base tracking-tight text-dark-50 leading-tight">
              AI-Job-Hunt<span className="text-accent">-Agent</span>
            </div>
            <div className="text-xs font-mono text-dark-300 leading-none mt-0.5">
              Autonomous pipeline
            </div>
          </div>
        </a>

        <nav aria-label="Primary" className="hidden md:flex items-center gap-6">
          {navLinks.map((link) => (
            <a
              key={link.href}
              href={link.href}
              onClick={(e) => handleScrollTo(e, link.href)}
              className="text-xs font-medium text-dark-200 hover:text-dark-50 transition-colors duration-150 py-2"
            >
              {link.label}
            </a>
          ))}
        </nav>

        <div className="hidden sm:flex items-center gap-2.5">
          <LanguageSelector />

          <a
            href="https://github.com/Akash-ku-Mallick/AI-Job-Hunt"
            target="_blank"
            rel="noopener noreferrer"
            className="ui-btn inline-flex items-center gap-2 px-3 py-2 min-h-[36px] rounded-lg border border-white/[0.08] bg-dark-800 hover:bg-dark-700 hover:border-white/[0.14] text-xs font-medium text-dark-100"
          >
            <Github className="w-3.5 h-3.5 text-dark-200" strokeWidth={1.75} />
            <span>GitHub</span>
          </a>

          <a
            href="#simulator"
            onClick={(e) => handleScrollTo(e, '#simulator')}
            className="ui-btn ui-btn-lift inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[36px] rounded-lg bg-accent hover:bg-accent-hover text-white font-semibold text-xs shadow-[inset_0_1px_0_rgba(255,255,255,0.16)]"
          >
            <span>{t('nav.getStarted', 'Try Match Simulator')}</span>
            <ArrowRight className="w-3.5 h-3.5" strokeWidth={1.75} />
          </a>
        </div>

        <div className="flex sm:hidden items-center gap-2">
          <LanguageSelector compact />
          <button
            ref={menuButtonRef}
            type="button"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            className="ui-btn inline-flex items-center justify-center w-11 h-11 rounded-lg bg-dark-800 hover:bg-dark-700 border border-white/[0.08] text-dark-100"
            aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={mobileMenuOpen}
            aria-controls="mobile-nav-menu"
          >
            {mobileMenuOpen ? (
              <X className="w-5 h-5" strokeWidth={1.75} />
            ) : (
              <Menu className="w-5 h-5" strokeWidth={1.75} />
            )}
          </button>
        </div>
      </div>

      {mobileMenuOpen && (
        <div
          id="mobile-nav-menu"
          className="mobile-menu-enter sm:hidden bg-dark-900 border-b border-white/[0.08] px-4 py-4 space-y-1 shadow-dark-lg"
        >
          <nav aria-label="Mobile" className="space-y-1">
            {navLinks.map((link) => (
              <a
                key={link.href}
                href={link.href}
                onClick={(e) => handleScrollTo(e, link.href)}
                className="flex items-center min-h-[44px] px-3 rounded-lg text-sm font-medium text-dark-200 hover:text-dark-50 hover:bg-dark-800 transition-colors duration-150"
              >
                {link.label}
              </a>
            ))}
          </nav>
          <div className="pt-3 mt-2 border-t border-white/[0.08] flex items-center gap-3">
            <a
              href="https://github.com/Akash-ku-Mallick/AI-Job-Hunt"
              target="_blank"
              rel="noopener noreferrer"
              className="ui-btn flex-1 inline-flex items-center justify-center min-h-[44px] rounded-lg bg-dark-800 border border-white/[0.08] text-xs font-medium text-dark-100"
            >
              GitHub Repo
            </a>
            <a
              href="#simulator"
              onClick={(e) => handleScrollTo(e, '#simulator')}
              className="ui-btn flex-1 inline-flex items-center justify-center min-h-[44px] rounded-lg bg-accent hover:bg-accent-hover text-white font-semibold text-xs"
            >
              {t('nav.getStarted', 'Try Match Simulator')}
            </a>
          </div>
        </div>
      )}
    </header>
  );
};

export default Navbar;
