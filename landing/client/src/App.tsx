import React, { Suspense, useEffect } from 'react';
import Navbar from './components/layout/Navbar';
import Footer from './components/layout/Footer';
import SkeletonLoader from './components/common/SkeletonLoader';

const HeroSection = React.lazy(() => import('./components/hero/HeroSection'));
const FeaturesSection = React.lazy(() => import('./components/features/FeaturesSection'));
const SimulatorSection = React.lazy(() => import('./components/simulator/SimulatorSection'));
const ArchitectureSection = React.lazy(() => import('./components/architecture/ArchitectureSection'));
const ContributorsSection = React.lazy(() => import('./components/contributors/ContributorsSection'));
const FeedbackSection = React.lazy(() => import('./components/feedback/FeedbackSection'));

function useScrollReveal() {
  useEffect(() => {
    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('revealed');
            io.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.08, rootMargin: '0px 0px -20px 0px' }
    );

    function observeNew() {
      document
        .querySelectorAll('.reveal:not(.revealed), .reveal-left:not(.revealed), .reveal-right:not(.revealed), .reveal-scale:not(.revealed)')
        .forEach((el) => io.observe(el));
    }

    observeNew();

    // Watch for lazy-loaded components adding new .reveal elements
    const mo = new MutationObserver(observeNew);
    mo.observe(document.body, { childList: true, subtree: true });

    return () => {
      io.disconnect();
      mo.disconnect();
    };
  }, []);
}

export default function App() {
  useScrollReveal();

  return (
    <div className="min-h-screen bg-dark-900 text-dark-50 relative overflow-hidden flex flex-col font-sans">
      {/* Animated dot background */}
      <div className="fixed inset-0 pointer-events-none z-0 dot-bg-animated" />

      {/* Ambient glow orbs */}
      <div className="fixed inset-0 pointer-events-none z-0 overflow-hidden">
        <div className="absolute -top-40 left-1/4 w-[600px] h-[600px] bg-accent/5 rounded-full blur-[180px]" />
        <div className="absolute top-1/2 -right-32 w-[500px] h-[500px] bg-cyan/5 rounded-full blur-[160px]" />
        <div className="absolute bottom-10 left-10 w-[450px] h-[450px] bg-accent/3 rounded-full blur-[150px]" />
      </div>

      <Navbar />

      <main className="relative z-10 flex-1">
        <Suspense fallback={<SkeletonLoader type="terminal" className="my-24 max-w-4xl mx-auto" />}>
          <HeroSection />
        </Suspense>

        {/* Marquee Divider */}
        <div className="relative overflow-hidden py-6 border-y border-white/[0.04]">
          <div className="marquee-track">
            {[...Array(2)].map((_, i) => (
              <div key={i} className="flex items-center gap-8 px-4 whitespace-nowrap">
                {[
                  'Zero-Hallucination AI',
                  'ATS Optimized',
                  'Open Source',
                  'Autonomous Agent',
                  'PDF & DOCX',
                  'IMAP Listener',
                  'Groq & Ollama',
                  'Browser Automation',
                  'Google Sheets Sync',
                  'Real-Time Matching',
                ].map((text, j) => (
                  <React.Fragment key={j}>
                    <span className="text-sm font-bold text-dark-300 tracking-wide uppercase">
                      {text}
                    </span>
                    <span className="w-1.5 h-1.5 rounded-full bg-accent/40" />
                  </React.Fragment>
                ))}
              </div>
            ))}
          </div>
        </div>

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
