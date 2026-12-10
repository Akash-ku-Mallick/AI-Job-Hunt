import React, { Suspense } from 'react';
import Navbar from './components/layout/Navbar';
import Footer from './components/layout/Footer';
import SkeletonLoader from './components/common/SkeletonLoader';

const HeroSection = React.lazy(() => import('./components/hero/HeroSection'));
const FeaturesSection = React.lazy(() => import('./components/features/FeaturesSection'));
const SimulatorSection = React.lazy(() => import('./components/simulator/SimulatorSection'));
const ArchitectureSection = React.lazy(() => import('./components/architecture/ArchitectureSection'));
const ContributorsSection = React.lazy(() => import('./components/contributors/ContributorsSection'));
const FeedbackSection = React.lazy(() => import('./components/feedback/FeedbackSection'));

const CAPABILITIES_STRIP = [
  'Zero-hallucination CV tailoring',
  'Groq, OpenRouter & Ollama queue',
  '6 portal scrapers',
  'LinkedIn intent SmartLists',
  'PDF & DOCX synthesis',
  'Message-ID IMAP watcher',
  'HTML run reports',
  'Cloudflare Quick Tunnel',
  'FCM web push & Telegram',
  'MCP server',
];

export default function App() {
  return (
    <div className="min-h-screen bg-dark-900 text-dark-50 relative flex flex-col font-sans">
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>

      {/* Subtle static dot grid */}
      <div className="fixed inset-0 pointer-events-none z-0 dot-bg opacity-60" aria-hidden="true" />

      <Navbar />

      <main id="main-content" tabIndex={-1} className="relative z-10 flex-1 outline-none">
        <Suspense fallback={<SkeletonLoader type="terminal" className="my-24 max-w-4xl mx-auto" />}>
          <HeroSection />
        </Suspense>

        {/* Calm Capability Strip */}
        <section
          aria-label="Platform capabilities"
          className="border-y border-white/[0.07] bg-[#111114]/70"
        >
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4">
            <ul className="flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-xs font-mono text-dark-200">
              {CAPABILITIES_STRIP.map((item) => (
                <li key={item} className="flex items-center gap-2">
                  <span className="w-1.5 h-1.5 rounded-full bg-accent/70 shrink-0" aria-hidden="true" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <Suspense fallback={<SkeletonLoader type="section" />}>
          <FeaturesSection />
        </Suspense>

        <Suspense fallback={<SkeletonLoader type="section" />}>
          <SimulatorSection />
        </Suspense>

        <Suspense fallback={<SkeletonLoader type="section" />}>
          <ArchitectureSection />
        </Suspense>

        <Suspense fallback={<SkeletonLoader type="section" />}>
          <ContributorsSection />
        </Suspense>

        <Suspense fallback={<SkeletonLoader type="section" />}>
          <FeedbackSection />
        </Suspense>
      </main>

      <Footer />
    </div>
  );
}
