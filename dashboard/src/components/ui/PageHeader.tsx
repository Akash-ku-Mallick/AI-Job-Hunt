import React from "react";
import type { LucideIcon } from "lucide-react";

interface PageHeaderProps {
  title: string;
  description?: React.ReactNode;
  icon?: LucideIcon;
  badge?: React.ReactNode;
  actions?: React.ReactNode;
  children?: React.ReactNode;
}

export default function PageHeader({ title, description, icon: Icon, badge, actions, children }: PageHeaderProps) {
  return (
    <header className="sticky top-0 z-20 w-full shrink-0 border-b border-white/[0.07] bg-[#0d0f15]/95 backdrop-blur-md">
      <div className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8">
        <div className="flex min-w-0 items-center gap-3">
          {Icon && (
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/[0.08] bg-white/[0.04] text-slate-300">
              <Icon className="h-4 w-4" />
            </div>
          )}
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="truncate text-base font-semibold tracking-tight text-slate-100 sm:text-lg">{title}</h1>
              {badge}
            </div>
            {description && <p className="truncate text-xs text-slate-400 mt-0.5">{description}</p>}
          </div>
        </div>
        {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
      </div>
      {children && <div className="px-4 sm:px-6 lg:px-8 pb-2">{children}</div>}
    </header>
  );
}
