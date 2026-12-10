import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Briefcase, FileCode, CheckCircle2, ChevronRight } from 'lucide-react';
import SectionHeading from '../common/SectionHeading';
import ScoreMeter from './ScoreMeter';
import PrepTopicsList from './PrepTopicsList';
import NatureSelect, { OptionType } from '../common/NatureSelect';
import { BronzeDonutChart } from '../common/Illustrations';

interface SampleJob {
  id: string;
  title: string;
  company: string;
  location: string;
  skills: string[];
  matchScore: number;
  acceptanceChance: number;
  reasoning: string;
  prepTopics: string[];
}

const SAMPLE_JOBS: SampleJob[] = [
  {
    id: 'job-1',
    title: 'Lead Frontend / React Native Engineer',
    company: 'Fintech Scaleup',
    location: 'Remote, India',
    skills: ['React 19', 'TypeScript', 'Redux Toolkit', 'Tailwind', 'Real-Time WebSockets'],
    matchScore: 95,
    acceptanceChance: 91,
    reasoning:
      'Direct factual overlap in production Next.js/React architecture, state orchestration, and mobile real-time applications.',
    prepTopics: [
      'React Concurrent Rendering & Fiber Reconciliation',
      'High-throughput WebSocket state caching in Redux',
      'Offline sync & optimistic UI architecture in React Native',
    ],
  },
  {
    id: 'job-2',
    title: 'AI Automation & Agentic Workflow Engineer',
    company: 'Autonomous Systems Corp',
    location: 'Gurugram / Remote',
    skills: ['Python 3.11', 'Groq / Llama 3.2', 'Ollama', 'Headless Browser-Act', 'MongoDB'],
    matchScore: 92,
    acceptanceChance: 86,
    reasoning:
      'Demonstrated experience building end-to-end multi-portal signup bots, IMAP email listeners, and zero-hallucination prompting.',
    prepTopics: [
      'Resilient headless session persistence & Anti-bot evasion',
      'LLM structured JSON outputs and schema validation with Pydantic',
      'Socket-level SMTP handshake verification algorithms',
    ],
  },
  {
    id: 'job-3',
    title: 'Fullstack MERN & Cloud Platform Specialist',
    company: 'Enterprise Cloud Solutions',
    location: 'Hybrid, Bangalore',
    skills: ['Node.js', 'Express', 'MongoDB', 'Docker', 'Google Cloud APIs'],
    matchScore: 88,
    acceptanceChance: 82,
    reasoning:
      'Strong fit across RESTful backend design, Google Sheets API OAuth integrations, and automated document compilation.',
    prepTopics: [
      'MongoDB indexing strategies for high-frequency activity logs',
      'OAuth 2.0 token caching and service account delegation',
      'Idempotent batch processing pipelines in Node/Python',
    ],
  },
];

export const SimulatorSection: React.FC = () => {
  const { t } = useTranslation();
  const [selectedJobId, setSelectedJobId] = useState<string>(SAMPLE_JOBS[0].id);

  const currentJob = SAMPLE_JOBS.find((j) => j.id === selectedJobId) || SAMPLE_JOBS[0];

  return (
    <section id="simulator" className="py-20 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto relative z-10">
      <SectionHeading
        tag={t('simulator.tag', 'Interactive Demo')}
        heading={t('simulator.heading', 'Try the AI Match Evaluator')}
        subheading={t(
          'simulator.subheading',
          'Select a role and inspect how our LLM calculates alignment, acceptance probability, and tailored prep topics.'
        )}
      />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Job Selector */}
        <div className="lg:col-span-5 space-y-4 text-left">
          <div className="text-xs font-mono font-medium text-dark-200 flex items-center gap-2">
            <Briefcase className="w-4 h-4 text-accent" strokeWidth={1.75} />
            <span>{t('simulator.selectJob', 'Select Target Role')}</span>
          </div>

          <NatureSelect
            id="simulator-role-select"
            aria-label={t('simulator.selectJob', 'Select Target Role')}
            options={SAMPLE_JOBS.map((j) => ({
              value: j.id,
              label: `${j.title} · ${j.company}`,
            }))}
            value={{
              value: currentJob.id,
              label: `${currentJob.title} · ${currentJob.company}`,
            }}
            onChange={(selected) => {
              if (selected) {
                setSelectedJobId((selected as OptionType).value);
              }
            }}
          />

          <div className="space-y-2.5 pt-1">
            {SAMPLE_JOBS.map((job) => {
              const isSelected = job.id === selectedJobId;
              return (
                <button
                  key={job.id}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => setSelectedJobId(job.id)}
                  className={`ui-btn w-full p-4 rounded-xl border text-left flex items-center justify-between gap-3 cursor-pointer ${
                    isSelected
                      ? 'bg-accent/10 border-accent/40'
                      : 'bg-[#111114] border-white/[0.08] hover:border-white/[0.14] hover:bg-dark-800'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-dark-50 mb-1 truncate">
                      {job.title}
                    </div>
                    <div className="text-xs text-dark-200 flex items-center gap-2">
                      <span>{job.company}</span>
                      <span className="text-dark-400" aria-hidden="true">·</span>
                      <span className="font-mono text-xs text-dark-300">{job.location}</span>
                    </div>
                  </div>
                  <div
                    className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                      isSelected ? 'bg-accent text-white' : 'bg-dark-800 text-dark-300'
                    }`}
                  >
                    <ChevronRight className="w-4 h-4" strokeWidth={1.75} />
                  </div>
                </button>
              );
            })}
          </div>

          <div className="p-5 rounded-xl bg-[#111114] border border-white/[0.08]">
            <div className="flex items-center gap-2 text-xs font-medium text-dark-50 mb-3">
              <FileCode className="w-4 h-4 text-accent" strokeWidth={1.75} />
              <span>Target role competencies</span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {currentJob.skills.map((skill) => (
                <span
                  key={skill}
                  className="px-2.5 py-1 rounded-md text-xs font-mono bg-dark-800 text-dark-100 border border-white/[0.07]"
                >
                  {skill}
                </span>
              ))}
            </div>
          </div>
        </div>

        {/* Right: AI Analysis Output */}
        <div className="lg:col-span-7 bg-[#111114] p-6 sm:p-8 rounded-2xl border border-white/[0.08] shadow-dark-md text-left space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-white/[0.07]">
            <div>
              <span className="text-xs font-mono text-dark-300">Evaluating match</span>
              <h3 className="text-lg sm:text-xl font-semibold text-dark-50 tracking-tight mt-0.5">
                {currentJob.title}
              </h3>
            </div>
            <div className="px-3 py-1 rounded-md bg-accent/10 border border-accent/20 text-xs font-mono text-accent-light">
              Groq · Llama 3.2
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-stretch">
            <ScoreMeter
              score={currentJob.matchScore}
              label={t('simulator.matchScore', 'Match Score')}
              sublabel="ATS keyword overlap"
              size={130}
            />
            <ScoreMeter
              score={currentJob.acceptanceChance}
              label={t('simulator.acceptanceChance', 'Interview Probability')}
              sublabel="Statistical callback"
              size={130}
            />
            <BronzeDonutChart
              matchScore={currentJob.matchScore}
              acceptanceChance={currentJob.acceptanceChance}
            />
          </div>

          <div className="p-5 rounded-xl bg-dark-800 border border-white/[0.06]">
            <div className="text-xs font-mono text-dark-200 font-medium mb-1.5 flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4 text-accent" strokeWidth={1.75} />
              <span>{t('simulator.reasoning', 'Recruiter Assessment Reasoning')}</span>
            </div>
            <p className="text-sm text-dark-100 leading-relaxed font-normal">
              {currentJob.reasoning}
            </p>
          </div>

          <PrepTopicsList
            topics={currentJob.prepTopics}
            title={t('simulator.prepTopics', 'Recommended Interview Prep Topics')}
          />
        </div>
      </div>
    </section>
  );
};

export default SimulatorSection;
