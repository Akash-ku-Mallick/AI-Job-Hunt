import React from 'react';
import { Github, GitCommit, Sparkles } from 'lucide-react';
import { Contributor } from '../../store/api/generatedApi';

interface ContributorCardProps {
  contributor: Contributor;
}

export const ContributorCard: React.FC<ContributorCardProps> = ({ contributor }) => {
  return (
    <div className="bg-[#faf1eb] p-6 sm:p-7 rounded-3xl border border-[#eac5ae] shadow-bronze-sm hover:border-[#c96e36] hover:shadow-bronze-md transition-all duration-300 flex flex-col justify-between text-left group">
      <div>
        {/* Header with Avatar & Details */}
        <div className="flex items-center gap-4 mb-4">
          <div className="relative">
            <img
              src={contributor.avatar}
              alt={contributor.name}
              className="w-14 h-14 rounded-2xl object-cover border-2 border-[#eac5ae] group-hover:border-[#c96e36] transition-colors shadow-sm"
              onError={(e) => {
                // Fallback avatar if offline
                (e.target as HTMLImageElement).src = `https://ui-avatars.com/api/?name=${encodeURIComponent(
                  contributor.name
                )}&background=c96e36&color=ffffff`;
              }}
            />
            {contributor.badges.includes('Maintainer') && (
              <div className="absolute -top-1.5 -right-1.5 p-1 rounded-full bg-[#c96e36] text-white shadow-sm">
                <Sparkles className="w-2.5 h-2.5" />
              </div>
            )}
          </div>

          <div className="flex-1 min-w-0">
            <h3 className="text-base font-bold text-[#28160b] truncate group-hover:text-[#c96e36] transition-colors">
              {contributor.name}
            </h3>
            <p className="text-xs text-[#794220] truncate font-medium">
              {contributor.role}
            </p>
            {contributor.commits && (
              <div className="flex items-center gap-1 text-[11px] font-mono text-[#794220] mt-1 font-semibold">
                <GitCommit className="w-3 h-3 text-[#c96e36]" />
                <span>{contributor.commits}+ commits</span>
              </div>
            )}
          </div>
        </div>

        {/* Contributions Tags */}
        <div className="mb-4">
          <div className="text-[10px] font-mono uppercase tracking-wider text-[#794220] font-bold mb-2">
            Focus Areas
          </div>
          <div className="flex flex-wrap gap-1.5">
            {contributor.contributions.map((area, idx) => (
              <span
                key={idx}
                className="px-2.5 py-1 rounded-xl text-[11px] font-mono bg-[#f4e2d7] text-[#512c15] border border-[#eac5ae]"
              >
                {area}
              </span>
            ))}
          </div>
        </div>
      </div>

      {/* Footer Badges & GitHub Link */}
      <div className="pt-4 border-t border-[#eac5ae]/60 flex items-center justify-between">
        <div className="flex gap-1.5 flex-wrap">
          {contributor.badges.map((badge, idx) => (
            <span
              key={idx}
              className="px-2.5 py-0.5 rounded-full text-[10px] font-mono font-bold bg-[#f4e2d7] text-[#c96e36] border border-[#eac5ae]"
            >
              {badge}
            </span>
          ))}
        </div>

        <a
          href={contributor.github}
          target="_blank"
          rel="noopener noreferrer"
          className="p-2 rounded-xl bg-[#f4e2d7] text-[#794220] hover:text-white hover:bg-[#c96e36] border border-[#eac5ae] transition-all"
          title="Visit GitHub Profile"
        >
          <Github className="w-4 h-4" />
        </a>
      </div>
    </div>
  );
};

export default ContributorCard;
