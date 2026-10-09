import type { ReactNode } from "react";

interface ConfigCardHeaderProps {
  icon: ReactNode;
  /** Tailwind classes for the icon tile (bg / border / text colour). */
  iconClassName: string;
  title: string;
  /** Optional pill shown under the title. */
  badge?: ReactNode;
  description: string;
  /** Controls row (toggle, edit/save buttons). Wraps under the title when narrow. */
  children?: ReactNode;
}

/** Shared header for configurator cards: icon + single-line title, badge, description, wrapping controls. */
export default function ConfigCardHeader({ icon, iconClassName, title, badge, description, children }: ConfigCardHeaderProps) {
  return (
    <div className="border-b border-slate-800 pb-4 space-y-3">
      <div className="flex items-start gap-3 min-w-0">
        <div className={`w-10 h-10 shrink-0 rounded-2xl border flex items-center justify-center ${iconClassName}`}>
          {icon}
        </div>
        <div className="min-w-0 flex-1">
          <h2 className="text-lg font-bold text-white tracking-tight truncate" title={title}>{title}</h2>
          {badge ? <div className="mt-1 flex flex-wrap gap-1.5 min-w-0">{badge}</div> : null}
        </div>
      </div>
      <p className="text-xs text-slate-400 leading-relaxed">{description}</p>
      {children ? <div className="flex flex-wrap items-center gap-2 min-w-0 [&>*]:shrink-0 [&_button]:whitespace-nowrap">{children}</div> : null}
    </div>
  );
}
