import React from 'react';
import { BookOpen, Check } from 'lucide-react';

interface PrepTopicsListProps {
  topics: string[];
  title?: string;
}

export const PrepTopicsList: React.FC<PrepTopicsListProps> = ({
  topics,
  title = 'Recommended Interview Prep Topics',
}) => {
  return (
    <div className="p-6 rounded-3xl bg-[#faf1eb] border border-[#eac5ae] shadow-bronze-sm text-left">
      <div className="flex items-center gap-2 mb-4">
        <div className="p-1.5 rounded-lg bg-[#f4e2d7] text-[#c96e36]">
          <BookOpen className="w-4 h-4" />
        </div>
        <h4 className="text-xs font-bold uppercase tracking-wider text-[#28160b]">
          {title}
        </h4>
      </div>
      <div className="space-y-2.5">
        {topics.map((topic, idx) => (
          <div
            key={idx}
            className="flex items-start gap-3 p-3 rounded-2xl bg-[#f4e2d7]/50 border border-[#eac5ae] hover:border-[#c96e36] transition-colors"
          >
            <div className="p-1 mt-0.5 rounded-full bg-[#c96e36] text-white">
              <Check className="w-3 h-3" />
            </div>
            <span className="text-xs text-[#28160b] font-medium leading-relaxed">
              {topic}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
};

export default PrepTopicsList;
