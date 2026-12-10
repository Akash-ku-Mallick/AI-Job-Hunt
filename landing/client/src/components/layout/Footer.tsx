import React from 'react';
import { useTranslation } from 'react-i18next';
import { Github, ExternalLink } from 'lucide-react';
import LanguageSelector from '../common/LanguageSelector';

export const Footer: React.FC = () => {
  const { t } = useTranslation();

  return (
    <footer className="border-t border-white/[0.07] bg-dark-950 text-dark-100 py-14 px-4 sm:px-6 lg:px-8 relative z-10">
      <div className="max-w-7xl mx-auto grid grid-cols-1 md:grid-cols-4 gap-10 mb-12">
        <div className="md:col-span-2 space-y-4">
          <a href="#" aria-label="Back to top" className="inline-block rounded-lg">
            <img
              src="/cover.svg"
              alt="AI Job Hunt Agent"
              className="h-11 w-auto max-w-full rounded-lg border border-white/[0.08]"
            />
          </a>
          <p className="text-sm text-dark-200 max-w-md leading-relaxed">
            {t(
              'footer.tagline',
              'Autonomous, strictly factual AI career operations. Source-available, zero-hallucination, and built for modern engineering pipelines.'
            )}
          </p>
          <div className="pt-1">
            <a
              href="https://github.com/Akash-ku-Mallick/AI-Job-Hunt"
              target="_blank"
              rel="noopener noreferrer"
              className="ui-btn inline-flex items-center gap-2 px-3.5 py-2 min-h-[36px] rounded-lg bg-dark-800 border border-white/[0.08] text-xs font-medium text-dark-100 hover:bg-dark-700 hover:border-white/[0.14]"
            >
              <Github className="w-3.5 h-3.5 text-dark-200" strokeWidth={1.75} />
              <span>Source repository</span>
              <ExternalLink className="w-3 h-3 text-dark-300" strokeWidth={1.75} />
            </a>
          </div>
        </div>

        <div>
          <h3 className="text-xs font-medium text-dark-50 mb-4">
            {t('footer.quickLinks', 'Quick links')}
          </h3>
          <ul className="space-y-2.5 text-sm text-dark-200">
            <li>
              <a href="#features" className="hover:text-dark-50 transition-colors duration-150">
                {t('nav.features', 'Features')}
              </a>
            </li>
            <li>
              <a href="#simulator" className="hover:text-dark-50 transition-colors duration-150">
                {t('nav.simulator', 'Match Simulator')}
              </a>
            </li>
            <li>
              <a href="#architecture" className="hover:text-dark-50 transition-colors duration-150">
                {t('nav.architecture', 'Architecture')}
              </a>
            </li>
            <li>
              <a href="#contributors" className="hover:text-dark-50 transition-colors duration-150">
                {t('nav.contributors', 'Contributors')}
              </a>
            </li>
          </ul>
        </div>

        <div>
          <h3 className="text-xs font-medium text-dark-50 mb-4">
            Language
          </h3>
          <div className="mb-3">
            <LanguageSelector placement="top" />
          </div>
          <p className="text-xs text-dark-300 leading-relaxed">
            Supports 9 international and Indian languages (EN, ES, FR, DE, HI, BN, TA, TE, OR).
          </p>
        </div>
      </div>

      <div className="max-w-7xl mx-auto pt-8 border-t border-white/[0.06] flex flex-col sm:flex-row items-center justify-between text-xs gap-4">
        <div className="text-dark-200">
          Built by{' '}
          <a
            href="https://github.com/Akash-ku-Mallick"
            target="_blank"
            rel="noopener noreferrer"
            className="text-dark-50 font-medium hover:underline"
          >
            Akash Kumar Mallick
          </a>{' '}
          and contributors
        </div>
        <div className="text-xs text-dark-300 font-mono">
          {t('footer.license', 'Copyright © 2026 Akash Kumar Mallick · Source-Available (Personal Use Only).')}
        </div>
      </div>
    </footer>
  );
};

export default Footer;
