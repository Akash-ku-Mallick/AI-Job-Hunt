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
          ? 'bg-[#faf1eb]/90 backdrop-blur-md border-b border-[#eac5ae] shadow-sm py-3'
          : 'bg-transparent py-5'
      }`}
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex items-center justify-between">
        {/* Brand Logo & Name */}
        <a href="#" className="flex items-center gap-3 group">
          <div className="p-2.5 rounded-2xl bg-[#c96e36] text-white shadow-bronze-sm group-hover:bg-[#a1582b] transition-all">
            <Sparkles className="w-5 h-5 text-[#faf1eb]" />
          </div>
          <div>
            <div className="font-black text-base sm:text-lg tracking-tight text-[#28160b]">
              AI-Job-Hunt<span className="text-[#c96e36]">-Agent</span>
            </div>
            <div className="text-[10px] font-mono text-[#794220] leading-none">
              Autonomous Operations
            </div>
          </div>
        </a>

        {/* Desktop Navigation Links */}
        <nav className="hidden md:flex items-center gap-7">
          {navLinks.map((link) => (
            <a
              key={link.href}
              href={link.href}
              onClick={(e) => handleScrollTo(e, link.href)}
              className="text-xs font-semibold text-[#512c15] hover:text-[#c96e36] transition-colors"
            >
              {link.label}
            </a>
          ))}
        </nav>

        {/* Right CTA Actions */}
        <div className="hidden sm:flex items-center gap-3">
          <LanguageSelector />

          <a
            href="https://github.com/Akash-ku-Mallick/AI-Job-Hunt"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-xl border border-[#eac5ae] bg-[#faf1eb] hover:bg-[#f4e2d7] text-xs font-semibold text-[#28160b] transition-all"
          >
            <Github className="w-3.5 h-3.5 text-[#794220]" />
            <span>GitHub</span>
          </a>

          <a
            href="#simulator"
            onClick={(e) => handleScrollTo(e, '#simulator')}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#c96e36] hover:bg-[#a1582b] active:bg-[#794220] text-white font-bold text-xs transition-all shadow-bronze-sm hover:shadow-bronze-md"
          >
            <span>{t('nav.getStarted', 'Try Demo')}</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </a>
        </div>

        {/* Mobile Hamburger Button */}
        <div className="flex sm:hidden items-center gap-2">
          <LanguageSelector compact />
          <button
            type="button"
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            className="p-2 rounded-xl bg-[#f4e2d7] border border-[#eac5ae] text-[#28160b]"
            aria-label="Toggle Navigation Menu"
          >
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {/* Mobile Dropdown Menu */}
      {mobileMenuOpen && (
        <div className="sm:hidden bg-[#faf1eb]/98 border-b border-[#eac5ae] px-5 py-4 space-y-3 backdrop-blur-xl animate-in slide-in-from-top-4">
          {navLinks.map((link) => (
            <a
              key={link.href}
              href={link.href}
              onClick={(e) => handleScrollTo(e, link.href)}
              className="block text-sm font-semibold text-[#512c15] hover:text-[#c96e36] py-1.5"
            >
              {link.label}
            </a>
          ))}
          <div className="pt-3 border-t border-[#eac5ae] flex items-center gap-3">
            <a
              href="https://github.com/Akash-ku-Mallick/AI-Job-Hunt"
              target="_blank"
              rel="noopener noreferrer"
              className="flex-1 text-center py-2.5 rounded-xl bg-[#f4e2d7] border border-[#eac5ae] text-xs font-bold text-[#28160b]"
            >
              GitHub Repo
            </a>
            <a
              href="#simulator"
              onClick={(e) => handleScrollTo(e, '#simulator')}
              className="flex-1 text-center py-2.5 rounded-xl bg-[#c96e36] text-white font-bold text-xs"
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
