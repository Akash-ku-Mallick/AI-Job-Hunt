import React from "react";
import type { LucideIcon } from "lucide-react";

interface PageHeaderProps {
  title: string;
  description?: React.ReactNode;
  icon?: LucideIcon;
  /** Small pill next to the title (e.g. a status or count) */
  badge?: React.ReactNode;
  /** Right-aligned controls (buttons, toggles) */
  actions?: React.ReactNode;
  /** Optional second row, e.g. section tabs */
  children?: React.ReactNode;
}

/**
 * Standard page header: full width, square, sticky to the top of the content column (the scroll
 * container next to the sidebar), so it follows the sidebar's width when it collapses.
 * Render it as the first element of a page, outside the page's padded container.
 */
export default function PageHeader({ title, description, icon: Icon, badge, actions, children }: PageHeaderProps) {
  return (
    <header className="sticky top-0 z-20 w-full shrink-0 border-b border-slate-800/80 bg-slate-950/90 backdrop-blur-md">
      <div className="flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8">
        <div className="flex min-w-0 items-center gap-3">
          {Icon && (
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-indigo-500/20 bg-indigo-500/10 text-indigo-400">
              <Icon className="h-5 w-5" />
            </div>
          )}
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="truncate text-lg font-bold tracking-tight text-white sm:text-xl">{title}</h1>
              {badge}
            </div>
            {description && <p className="truncate text-xs text-slate-400">{description}</p>}
          </div>
        </div>
        {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
      </div>
      {children && <div className="px-4 sm:px-6 lg:px-8">{children}</div>}
    </header>
  );
}
