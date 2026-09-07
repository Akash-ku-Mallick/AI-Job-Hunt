import React from 'react';
import { useTranslation } from 'react-i18next';
import { Sparkles, Github, Heart, ExternalLink } from 'lucide-react';
import LanguageSelector from '../common/LanguageSelector';

export const Footer: React.FC = () => {
  const { t } = useTranslation();

  return (
    <footer className="border-t border-[#eac5ae] bg-[#f4e2d7] text-[#512c15] py-14 px-4 sm:px-6 lg:px-8 relative z-10">
      <div className="max-w-7xl mx-auto grid grid-cols-1 md:grid-cols-4 gap-10 mb-12">
        {/* Col 1: Brand & Bio */}
        <div className="md:col-span-2 space-y-4">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-xl bg-[#c96e36] text-white">
              <Sparkles className="w-4 h-4" />
            </div>
            <span className="font-black text-lg tracking-tight text-[#28160b]">
              AI-Job-Hunt<span className="text-[#c96e36]">-Agent</span>
            </span>
          </div>
          <p className="text-xs sm:text-sm text-[#794220] max-w-md leading-relaxed font-normal">
            {t(
              'footer.tagline',
              'Autonomous, strictly factual AI career operations for developers. Open-source, zero-hallucination, and built for modern engineering pipelines.'
            )}
          </p>
          <div className="flex items-center gap-3 pt-2">
            <a
              href="https://github.com/Akash-ku-Mallick/AI-Job-Hunt"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-xl bg-[#faf1eb] border border-[#eac5ae] text-xs font-semibold text-[#28160b] hover:border-[#c96e36] transition-colors shadow-sm"
            >
              <Github className="w-3.5 h-3.5 text-[#794220]" />
              <span>Source Repository</span>
              <ExternalLink className="w-3 h-3 text-[#794220]" />
            </a>
          </div>
        </div>

        {/* Col 2: Navigation Links */}
        <div>
          <h4 className="text-xs font-bold uppercase tracking-wider text-[#28160b] mb-4">
            {t('footer.quickLinks', 'Quick Links')}
          </h4>
          <ul className="space-y-2.5 text-xs font-medium">
            <li>
              <a href="#features" className="hover:text-[#c96e36] transition-colors">
                {t('nav.features', 'Core Features')}
              </a>
            </li>
            <li>
              <a href="#simulator" className="hover:text-[#c96e36] transition-colors">
                {t('nav.simulator', 'Match Simulator')}
              </a>
            </li>
            <li>
              <a href="#architecture" className="hover:text-[#c96e36] transition-colors">
                {t('nav.architecture', 'Batch Pipeline')}
              </a>
            </li>
            <li>
              <a href="#contributors" className="hover:text-[#c96e36] transition-colors">
                {t('nav.contributors', 'Project Contributors')}
              </a>
            </li>
          </ul>
        </div>

        {/* Col 3: Language & Accessibility */}
        <div>
          <h4 className="text-xs font-bold uppercase tracking-wider text-[#28160b] mb-4">
            Language
          </h4>
          <div className="mb-3">
            <LanguageSelector />
          </div>
          <p className="text-[11px] text-[#794220] leading-relaxed">
            Supports English, हिन्दी, and ଓଡ଼ିଆ for global and regional accessibility.
          </p>
        </div>
      </div>

      <div className="max-w-7xl mx-auto pt-8 border-t border-[#eac5ae]/60 flex flex-col sm:flex-row items-center justify-between text-xs gap-4">
        <div className="flex items-center gap-1 text-[#794220]">
          <span>Designed with</span>
          <Heart className="w-3.5 h-3.5 text-[#c96e36] fill-[#c96e36]" />
          <span>by</span>
          <a
            href="https://github.com/Akash-ku-Mallick"
            target="_blank"
            rel="noopener noreferrer"
            className="text-[#28160b] font-bold hover:underline ml-1"
          >
            Akash Kumar Mallick
          </a>
          <span>& Contributors</span>
        </div>
        <div className="text-[11px] text-[#794220] font-mono">
          {t('footer.license', 'Released under the MIT License.')}
        </div>
      </div>
    </footer>
  );
};

export default Footer;
