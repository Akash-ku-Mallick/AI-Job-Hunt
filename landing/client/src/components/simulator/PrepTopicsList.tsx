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
    <div className="p-5 rounded-xl bg-dark-800 border border-white/[0.06] text-left">
      <div className="flex items-center gap-2 mb-3.5">
        <div className="w-7 h-7 rounded-md bg-accent/10 border border-accent/20 text-accent flex items-center justify-center">
          <BookOpen className="w-3.5 h-3.5" strokeWidth={1.75} />
        </div>
        <h4 className="text-xs font-medium text-dark-50">
          {title}
        </h4>
      </div>
      <ul className="space-y-2">
        {topics.map((topic) => (
          <li
            key={topic}
            className="flex items-start gap-3 p-3 rounded-lg bg-dark-900/70 border border-white/[0.06]"
          >
            <span className="w-5 h-5 mt-0.5 rounded-full bg-accent text-white flex items-center justify-center shrink-0">
              <Check className="w-3 h-3" strokeWidth={2} />
            </span>
            <span className="text-xs text-dark-100 font-normal leading-relaxed">
              {topic}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
};

export default PrepTopicsList;
