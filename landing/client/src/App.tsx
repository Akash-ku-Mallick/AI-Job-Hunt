import React, { Suspense } from 'react';
import Navbar from './components/layout/Navbar';
import Footer from './components/layout/Footer';
import SkeletonLoader from './components/common/SkeletonLoader';

// Lazy Loaded Sections (Strict Code Splitting & Performance Optimization)
const HeroSection = React.lazy(() => import('./components/hero/HeroSection'));
const FeaturesSection = React.lazy(() => import('./components/features/FeaturesSection'));
const SimulatorSection = React.lazy(() => import('./components/simulator/SimulatorSection'));
const ArchitectureSection = React.lazy(() => import('./components/architecture/ArchitectureSection'));
const ContributorsSection = React.lazy(() => import('./components/contributors/ContributorsSection'));
const FeedbackSection = React.lazy(() => import('./components/feedback/FeedbackSection'));

export default function App() {
  return (
    <div className="min-h-screen bg-[#faf1eb] text-[#28160b] relative overflow-hidden flex flex-col font-sans selection:bg-[#eac5ae] selection:text-[#512c15]">
      {/* Light Bronze Ambient Gradient Background Elements */}
      <div className="fixed inset-0 pointer-events-none z-0 overflow-hidden">
        <div className="absolute -top-40 left-1/4 w-[600px] h-[600px] bg-[#eac5ae]/25 rounded-full blur-[150px]" />
        <div className="absolute top-1/2 -right-32 w-[500px] h-[500px] bg-[#f4e2d7]/70 rounded-full blur-[130px]" />
        <div className="absolute bottom-10 left-10 w-[450px] h-[450px] bg-[#dfa886]/15 rounded-full blur-[140px]" />
      </div>

      {/* Persistent Navigation Bar */}
      <Navbar />

      {/* Main Content Area with Section-Level Suspense Boundaries */}
      <main className="relative z-10 flex-1">
        <Suspense fallback={<SkeletonLoader type="terminal" className="my-24 max-w-4xl mx-auto" />}>
          <HeroSection />
        </Suspense>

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

      {/* Persistent Footer */}
      <Footer />
    </div>
  );
}
