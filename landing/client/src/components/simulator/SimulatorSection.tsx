import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Sparkles, Briefcase, FileCode, CheckCircle2, ChevronRight } from 'lucide-react';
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
    <section id="simulator" className="py-24 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto relative z-10">
      <SectionHeading
        tag={t('simulator.tag', 'Interactive Demo')}
        heading={t('simulator.heading', 'Try the AI Match Evaluator')}
        subheading={t(
          'simulator.subheading',
          'Select a role and inspect how our LLM calculates alignment, acceptance probability, and tailored prep topics.'
        )}
      />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left: Job Selector */}
        <div className="lg:col-span-5 space-y-4 text-left">
          <div className="text-xs font-mono font-bold uppercase tracking-wider text-[#794220] flex items-center gap-2">
            <Briefcase className="w-4 h-4 text-[#c96e36]" />
            <span>{t('simulator.selectJob', 'Select Target Role')}</span>
          </div>

          {/* Quick Select via NatureSelect (react-select) */}
          <NatureSelect
            aria-label={t('simulator.selectJob', 'Select Target Role')}
            options={SAMPLE_JOBS.map((j) => ({
              value: j.id,
              label: `${j.title} • ${j.company}`,
            }))}
            value={{
              value: currentJob.id,
              label: `${currentJob.title} • ${currentJob.company}`,
            }}
            onChange={(selected) => {
              if (selected) {
                setSelectedJobId((selected as OptionType).value);
              }
            }}
          />

          {/* Role Cards List */}
          <div className="space-y-3 pt-2">
            {SAMPLE_JOBS.map((job) => {
              const isSelected = job.id === selectedJobId;
              return (
                <button
                  key={job.id}
                  type="button"
                  onClick={() => setSelectedJobId(job.id)}
                  className={`w-full p-4 rounded-3xl border text-left transition-all duration-200 flex items-center justify-between ${
                    isSelected
                      ? 'bg-[#f4e2d7] border-[#c96e36] shadow-bronze-sm'
                      : 'bg-[#faf1eb] border-[#eac5ae] hover:border-[#dfa886] hover:bg-[#f4e2d7]/50'
                  }`}
                >
                  <div>
                    <div className="text-sm font-bold text-[#28160b] mb-1">{job.title}</div>
                    <div className="text-xs text-[#794220] flex items-center gap-2 font-medium">
                      <span>{job.company}</span>
                      <span>•</span>
                      <span className="font-mono text-[11px]">{job.location}</span>
                    </div>
                  </div>
                  <div className={`p-2 rounded-xl ${isSelected ? 'bg-[#c96e36] text-white' : 'text-[#794220]'}`}>
                    <ChevronRight className="w-4 h-4" />
                  </div>
                </button>
              );
            })}
          </div>

          {/* Target Role Competencies Card */}
          <div className="p-5 rounded-3xl bg-[#f4e2d7]/60 border border-[#eac5ae]">
            <div className="flex items-center gap-2 text-xs font-bold text-[#28160b] mb-3">
              <FileCode className="w-4 h-4 text-[#c96e36]" />
              <span>Target Role Competencies</span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {currentJob.skills.map((skill, idx) => (
                <span
                  key={idx}
                  className="px-2.5 py-1 rounded-xl text-[11px] font-mono font-medium bg-[#faf1eb] text-[#512c15] border border-[#eac5ae]"
                >
                  {skill}
                </span>
              ))}
            </div>
          </div>
        </div>

        {/* Right: AI Analysis Output */}
        <div className="lg:col-span-7 bg-[#faf1eb] p-7 sm:p-9 rounded-3xl border border-[#eac5ae] shadow-bronze-md text-left space-y-6">
          <div className="flex items-center justify-between pb-4 border-b border-[#eac5ae]">
            <div>
              <span className="text-[11px] font-mono uppercase text-[#794220] font-bold">Evaluating Match</span>
              <h3 className="text-xl font-black text-[#28160b] tracking-tight">{currentJob.title}</h3>
            </div>
            <div className="px-3.5 py-1.5 rounded-full bg-[#f4e2d7] border border-[#eac5ae] text-xs font-mono font-bold text-[#794220] flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-[#c96e36]" />
              <span>Llama 3.2 / Groq</span>
            </div>
          </div>

          {/* Radial Score Meters + Stats Donut Chart */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-center">
            <ScoreMeter
              score={currentJob.matchScore}
              label={t('simulator.matchScore', 'Match Score')}
              sublabel="ATS Keyword Overlap"
              size={130}
            />
            <ScoreMeter
              score={currentJob.acceptanceChance}
              label={t('simulator.acceptanceChance', 'Interview Probability')}
              sublabel="Statistical Callback"
              size={130}
            />
            {/* Donut Chart from Reference Design */}
            <div className="p-3 bg-[#faf1eb] rounded-3xl border border-[#eac5ae] shadow-bronze-sm">
              <BronzeDonutChart total="1.7K" />
            </div>
          </div>

          {/* Recruiter Assessment Reasoning */}
          <div className="p-5 rounded-3xl bg-[#f4e2d7]/50 border border-[#eac5ae]">
            <div className="text-xs font-mono text-[#794220] font-bold uppercase tracking-wider mb-1.5 flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4 text-[#c96e36]" />
              <span>{t('simulator.reasoning', 'Recruiter Assessment Reasoning')}</span>
            </div>
            <p className="text-xs sm:text-sm text-[#28160b] leading-relaxed font-normal">
              "{currentJob.reasoning}"
            </p>
          </div>

          {/* Prep Topics List */}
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
