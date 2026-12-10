import i18n, { type BackendModule } from 'i18next';
import { initReactI18next } from 'react-i18next';

export const SUPPORTED_LANGUAGES = [
  { code: 'en', label: 'English', native: 'English', group: 'International' },
  { code: 'es', label: 'Spanish', native: 'Español', group: 'International' },
  { code: 'fr', label: 'French', native: 'Français', group: 'International' },
  { code: 'de', label: 'German', native: 'Deutsch', group: 'International' },
  { code: 'hi', label: 'Hindi', native: 'हिन्दी', group: 'Indian' },
  { code: 'bn', label: 'Bangla', native: 'বাংলা', group: 'Indian' },
  { code: 'ta', label: 'Tamil', native: 'தமிழ்', group: 'Indian' },
  { code: 'te', label: 'Telugu', native: 'తెలుగు', group: 'Indian' },
  { code: 'or', label: 'Odia', native: 'ଓଡ଼ିଆ', group: 'Indian' },
] as const;

export type SupportedLanguageCode = typeof SUPPORTED_LANGUAGES[number]['code'];

const SUPPORTED_CODES = new Set<string>(SUPPORTED_LANGUAGES.map((l) => l.code));

function resolveInitialLanguage(): SupportedLanguageCode {
  if (typeof localStorage !== 'undefined') {
    const saved = localStorage.getItem('ai_job_hunt_lang');
    if (saved && SUPPORTED_CODES.has(saved)) {
      return saved as SupportedLanguageCode;
    }
  }
  return 'en';
}

const publicLocalesBackend: BackendModule = {
  type: 'backend',
  init() {},
  read(language, _namespace, callback) {
    if (!SUPPORTED_CODES.has(language)) {
      callback(new Error(`Unsupported locale: ${language}`), null);
      return;
    }
    const baseUrl = import.meta.env.BASE_URL || '/';
    const normalizedBase = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
    fetch(`${normalizedBase}locales/${language}.json`)
      .then((res) => {
        if (!res.ok) throw new Error(`Failed to load locale ${language}: HTTP ${res.status}`);
        return res.json();
      })
      .then((data) => callback(null, data))
      .catch((err) => callback(err as Error, null));
  },
};

i18n
  .use(publicLocalesBackend)
  .use(initReactI18next)
  .init({
    lng: resolveInitialLanguage(),
    fallbackLng: 'en',
    supportedLngs: SUPPORTED_LANGUAGES.map((l) => l.code),
    ns: ['translation'],
    defaultNS: 'translation',
    interpolation: {
      escapeValue: false,
    },
    react: {
      useSuspense: false,
    },
  });

export default i18n;
