import React from 'react';
import { Github, GitCommit, Sparkles } from 'lucide-react';
import { Contributor } from '../../store/api/generatedApi';

interface ContributorCardProps {
  contributor: Contributor;
  index?: number;
}

export const ContributorCard: React.FC<ContributorCardProps> = ({ contributor, index = 0 }) => {
  return (
    <div
      className="reveal bg-dark-800 p-6 sm:p-7 rounded-3xl border border-white/[0.06] shadow-dark-sm hover:border-accent/20 hover:shadow-glow-sm transition-all duration-300 flex flex-col justify-between text-left group"
      style={{ '--stagger-index': index } as React.CSSProperties}
    >
      <div>
        <div className="flex items-center gap-4 mb-4">
          <div className="relative">
            <img
              src={contributor.avatar}
              alt={contributor.name}
              className="w-14 h-14 rounded-2xl object-cover border-2 border-white/[0.06] group-hover:border-accent/30 transition-colors shadow-sm grayscale group-hover:grayscale-0 transition-all duration-500"
              onError={(e) => {
                (e.target as HTMLImageElement).src = `https://ui-avatars.com/api/?name=${encodeURIComponent(
                  contributor.name
                )}&background=f97316&color=ffffff`;
              }}
            />
            {contributor.badges.includes('Maintainer') && (
              <div className="absolute -top-1.5 -right-1.5 p-1 rounded-full bg-accent text-white shadow-glow-sm">
                <Sparkles className="w-2.5 h-2.5" />
              </div>
            )}
          </div>

          <div className="flex-1 min-w-0">
            <h3 className="text-base font-bold text-dark-50 truncate group-hover:text-accent transition-colors">
              {contributor.name}
            </h3>
            <p className="text-xs text-dark-300 truncate font-medium">
              {contributor.role}
            </p>
            {contributor.commits && (
              <div className="flex items-center gap-1 text-[11px] font-mono text-dark-400 mt-1 font-semibold">
                <GitCommit className="w-3 h-3 text-accent" />
                <span>{contributor.commits}+ commits</span>
              </div>
            )}
          </div>
        </div>

        <div className="mb-4">
          <div className="text-[10px] font-mono uppercase tracking-wider text-dark-400 font-bold mb-2">
            Focus Areas
          </div>
          <div className="flex flex-wrap gap-1.5">
            {contributor.contributions.map((area, idx) => (
              <span
                key={idx}
                className="px-2.5 py-1 rounded-xl text-[11px] font-mono bg-dark-700 text-dark-100 border border-white/[0.04]"
              >
                {area}
              </span>
            ))}
          </div>
        </div>
      </div>

      <div className="pt-4 border-t border-white/[0.04] flex items-center justify-between">
        <div className="flex gap-1.5 flex-wrap">
          {contributor.badges.map((badge, idx) => (
            <span
              key={idx}
              className="px-2.5 py-0.5 rounded-full text-[10px] font-mono font-bold bg-accent/10 text-accent border border-accent/20"
            >
              {badge}
            </span>
          ))}
        </div>

        <a
          href={contributor.github}
          target="_blank"
          rel="noopener noreferrer"
          className="p-2 rounded-xl bg-dark-700 text-dark-300 hover:text-white hover:bg-accent border border-white/[0.04] transition-all"
          title="Visit GitHub Profile"
        >
          <Github className="w-4 h-4" />
        </a>
      </div>
    </div>
  );
};

export default ContributorCard;
