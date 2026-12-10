import React from 'react';
import { Github, GitCommit } from 'lucide-react';
import { Contributor } from '../../store/api/generatedApi';

interface ContributorCardProps {
  contributor: Contributor;
}

export const ContributorCard: React.FC<ContributorCardProps> = ({ contributor }) => {
  return (
    <div className="bg-[#111114] p-6 rounded-xl border border-white/[0.08] shadow-dark-sm flex flex-col justify-between text-left">
      <div>
        <div className="flex items-center gap-4 mb-5">
          <img
            src={contributor.avatar}
            alt={contributor.name}
            className="w-12 h-12 rounded-xl object-cover border border-white/[0.08] shrink-0"
            onError={(e) => {
              (e.target as HTMLImageElement).src = `https://ui-avatars.com/api/?name=${encodeURIComponent(
                contributor.name
              )}&background=f97316&color=ffffff`;
            }}
          />

          <div className="flex-1 min-w-0">
            <h3 className="text-base font-semibold text-dark-50 truncate">
              {contributor.name}
            </h3>
            <p className="text-xs text-dark-200 truncate font-normal">
              {contributor.role}
            </p>
            {contributor.commits !== undefined && (
              <div className="flex items-center gap-1.5 text-xs font-mono text-dark-300 mt-1 tabular-nums">
                <GitCommit className="w-3.5 h-3.5 text-accent" strokeWidth={1.75} />
                <span>{contributor.commits}+ commits</span>
              </div>
            )}
          </div>
        </div>

        <div className="mb-5">
          <div className="text-xs font-mono text-dark-300 mb-2">
            Focus areas
          </div>
          <div className="flex flex-wrap gap-1.5">
            {contributor.contributions.map((area) => (
              <span
                key={area}
                className="px-2.5 py-1 rounded-md text-xs font-mono bg-dark-800 text-dark-100 border border-white/[0.06]"
              >
                {area}
              </span>
            ))}
          </div>
        </div>
      </div>

      <div className="pt-4 border-t border-white/[0.06] flex items-center justify-between gap-2">
        <div className="flex gap-1.5 flex-wrap">
          {contributor.badges.map((badge) => (
            <span
              key={badge}
              className="px-2.5 py-0.5 rounded-md text-xs font-mono font-medium bg-accent/10 text-accent-light border border-accent/20"
            >
              {badge}
            </span>
          ))}
        </div>

        <a
          href={contributor.github}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`Visit ${contributor.name} on GitHub`}
          className="ui-btn inline-flex items-center justify-center w-10 h-10 rounded-lg bg-dark-800 hover:bg-dark-700 text-dark-200 hover:text-dark-50 border border-white/[0.08] shrink-0"
        >
          <Github className="w-4 h-4" strokeWidth={1.75} />
        </a>
      </div>
    </div>
  );
};

export default ContributorCard;
