"use client";

import {
  Activity,
  Building2,
  Clock,
  Mail,
  MessageSquareReply,
  NotebookPen,
  TrendingUp,
  Users,
} from "lucide-react";

export interface AgencyAnalyticsData {
  kpis: {
    totalAgencies: number;
    registeredAgencies: number;
    cvSubmittedAgencies: number;
    totalStaff: number;
    staffWithEmail: number;
    emailsSent: number;
    staffContacted: number;
    repliesCount: number;
    replyRatePct: number;
    followUpsDue: number;
    bouncedCount: number;
    notesCount: number;
  };
  agencyBreakdown: {
    agencyId: string;
    name: string;
    priority: number;
    status: string;
    registrationStatus: string;
    staffCount: number;
    verifiedEmailCount: number;
    contactedStaffCount: number;
    emailsSentCount: number;
    repliesCount: number;
    replyRatePct: number;
    notesCount: number;
    lastActivityAt: string | null;
    nextAction: string;
  }[];
  followUpQueue: {
    agencyId: string;
    agencyName: string;
    toEmail: string;
    subject: string;
    daysSinceSent: number;
  }[];
  dailyActivity: {
    date: string;
    emails: number;
    replies: number;
    notes: number;
  }[];
}

export default function AgencyAnalyticsView({
  analytics,
  loading,
  onSelectAgency,
}: {
  analytics: AgencyAnalyticsData | null;
  loading: boolean;
  onSelectAgency: (agencyId: string) => void;
}) {
  if (loading && !analytics) {
    return (
      <div className="p-10 text-center text-slate-400 text-xs font-mono">
        Calculating agency channel funnel and progress metrics...
      </div>
    );
  }
  if (!analytics) return null;

  const { kpis, agencyBreakdown, followUpQueue, dailyActivity } = analytics;
  const maxDaily = Math.max(
    1,
    ...dailyActivity.map((d) => d.emails + d.replies + d.notes)
  );

  const statCards = [
    {
      label: "Agencies Registered",
      value: `${kpis.registeredAgencies} / ${kpis.totalAgencies}`,
      sub: `${kpis.cvSubmittedAgencies} CV submitted`,
      icon: Building2,
      tone: "text-emerald-400 bg-emerald-500/10 border-emerald-500/20",
    },
    {
      label: "HR & Consultants",
      value: String(kpis.totalStaff),
      sub: `${kpis.staffWithEmail} with email (${kpis.staffContacted} contacted)`,
      icon: Users,
      tone: "text-sky-400 bg-sky-500/10 border-sky-500/20",
    },
    {
      label: "Emails Sent / Replies",
      value: `${kpis.emailsSent} / ${kpis.repliesCount}`,
      sub: `${kpis.replyRatePct}% response rate · ${kpis.bouncedCount} bounced`,
      icon: MessageSquareReply,
      tone: "text-indigo-400 bg-indigo-500/10 border-indigo-500/20",
    },
    {
      label: "Follow-ups Due",
      value: String(kpis.followUpsDue),
      sub: `${kpis.notesCount} progress notes logged`,
      icon: Clock,
      tone: "text-amber-400 bg-amber-500/10 border-amber-500/20",
    },
  ];

  const funnelStages = [
    { label: "Total HR & Staff", val: kpis.totalStaff, color: "bg-slate-500" },
    { label: "With Email", val: kpis.staffWithEmail, color: "bg-sky-500" },
    { label: "Contacted", val: kpis.staffContacted, color: "bg-indigo-500" },
    { label: "Replied", val: kpis.repliesCount, color: "bg-emerald-500" },
  ];
  const funnelMax = Math.max(1, kpis.totalStaff);

  return (
    <div className="space-y-6">
      {/* Top KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {statCards.map((c) => {
          const Icon = c.icon;
          return (
            <div
              key={c.label}
              className="bg-slate-900/80 border border-slate-800/80 rounded-2xl p-4 space-y-2"
            >
              <div className="flex items-center justify-between">
                <span className="text-[11px] uppercase tracking-wider text-slate-400 font-semibold">
                  {c.label}
                </span>
                <div className={`w-8 h-8 rounded-xl border flex items-center justify-center ${c.tone}`}>
                  <Icon size={15} />
                </div>
              </div>
              <div className="text-2xl font-bold text-white tabular-nums">{c.value}</div>
              <p className="text-[11px] text-slate-400">{c.sub}</p>
            </div>
          );
        })}
      </div>

      {/* Funnel + 14-day Activity */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-5 bg-slate-900/80 border border-slate-800/80 rounded-2xl p-5 space-y-4">
          <h3 className="text-sm font-bold text-white flex items-center gap-2">
            <TrendingUp size={15} className="text-emerald-400" />
            Recruiter Conversion Funnel
          </h3>
          <div className="space-y-3">
            {funnelStages.map((st) => {
              const pct = Math.round((st.val / funnelMax) * 100);
              return (
                <div key={st.label} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-300 font-medium">{st.label}</span>
                    <span className="font-mono text-slate-400">
                      {st.val} ({pct}%)
                    </span>
                  </div>
                  <div className="h-2 bg-slate-950 rounded-full overflow-hidden border border-slate-800">
                    <div
                      className={`h-full ${st.color} rounded-full transition-all`}
                      style={{ width: `${Math.max(st.val > 0 ? 4 : 0, pct)}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="lg:col-span-7 bg-slate-900/80 border border-slate-800/80 rounded-2xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              <Activity size={15} className="text-sky-400" />
              Last 14 Days Activity (Emails, Replies & Notes)
            </h3>
            <div className="flex items-center gap-3 text-[10px] text-slate-400 font-mono">
              <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-sm bg-sky-500" /> Emails</span>
              <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-sm bg-emerald-500" /> Replies</span>
              <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-sm bg-amber-400" /> Notes</span>
            </div>
          </div>
          <div className="h-36 flex items-end gap-1.5 pt-2">
            {dailyActivity.map((d) => {
              const total = d.emails + d.replies + d.notes;
              const hPct = Math.round((total / maxDaily) * 100);
              return (
                <div key={d.date} className="flex-1 flex flex-col items-center gap-1 min-w-0 group" title={`${d.date}: ${d.emails} sent, ${d.replies} replies, ${d.notes} notes`}>
                  <div className="w-full h-24 flex flex-col justify-end rounded-md bg-slate-950/80 border border-slate-800/60 p-0.5">
                    {total > 0 && (
                      <div className="w-full flex flex-col gap-0.5 overflow-hidden rounded" style={{ height: `${Math.max(12, hPct)}%` }}>
                        {d.replies > 0 && <div className="bg-emerald-500 flex-1" />}
                        {d.emails > 0 && <div className="bg-sky-500 flex-1" />}
                        {d.notes > 0 && <div className="bg-amber-400 flex-1" />}
                      </div>
                    )}
                  </div>
                  <span className="text-[9px] font-mono text-slate-500 truncate w-full text-center">
                    {d.date.slice(5)}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Agency Comparison Matrix */}
      <div className="bg-slate-900/80 border border-slate-800/80 rounded-2xl p-5 space-y-4 overflow-hidden">
        <h3 className="text-sm font-bold text-white flex items-center gap-2">
          <Building2 size={15} className="text-indigo-400" />
          Agency Progress Matrix (Click to Open Workspace)
        </h3>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-800 text-slate-400 font-mono text-[11px]">
                <th className="pb-2.5 pr-3">#</th>
                <th className="pb-2.5 pr-3">Agency</th>
                <th className="pb-2.5 pr-3">Portal / CV</th>
                <th className="pb-2.5 pr-3 text-right">HR Staff</th>
                <th className="pb-2.5 pr-3 text-right">Contacted</th>
                <th className="pb-2.5 pr-3 text-right">Emails Sent</th>
                <th className="pb-2.5 pr-3 text-right">Replies</th>
                <th className="pb-2.5 pr-3 text-right">Notes</th>
                <th className="pb-2.5">Recommended Next Step</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {agencyBreakdown.map((row) => (
                <tr
                  key={row.agencyId}
                  onClick={() => onSelectAgency(row.agencyId)}
                  className="hover:bg-slate-800/40 cursor-pointer transition-colors"
                >
                  <td className="py-3 pr-3 font-mono text-slate-500">{row.priority}</td>
                  <td className="py-3 pr-3 font-semibold text-slate-100">{row.name}</td>
                  <td className="py-3 pr-3">
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-mono border ${
                        row.registrationStatus === "CV_SUBMITTED"
                          ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/30"
                          : row.registrationStatus === "REGISTERED"
                            ? "bg-sky-500/15 text-sky-300 border-sky-500/30"
                            : "bg-slate-800 text-slate-400 border-slate-700"
                      }`}
                    >
                      {row.registrationStatus.replace("_", " ")}
                    </span>
                  </td>
                  <td className="py-3 pr-3 text-right font-mono text-slate-300">
                    {row.staffCount} <span className="text-slate-500">({row.verifiedEmailCount}✉️)</span>
                  </td>
                  <td className="py-3 pr-3 text-right font-mono text-slate-300">{row.contactedStaffCount}</td>
                  <td className="py-3 pr-3 text-right font-mono text-slate-300">{row.emailsSentCount}</td>
                  <td className="py-3 pr-3 text-right font-mono text-emerald-400">
                    {row.repliesCount} {row.emailsSentCount > 0 ? `(${row.replyRatePct}%)` : ""}
                  </td>
                  <td className="py-3 pr-3 text-right font-mono text-amber-300">
                    <span className="inline-flex items-center gap-1">
                      <NotebookPen size={11} /> {row.notesCount}
                    </span>
                  </td>
                  <td className="py-3 text-slate-300">{row.nextAction}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Follow-up Alerts */}
      {followUpQueue.length > 0 && (
        <div className="bg-amber-950/15 border border-amber-500/25 rounded-2xl p-5 space-y-3">
          <h3 className="text-sm font-bold text-amber-200 flex items-center gap-2">
            <Mail size={15} className="text-amber-400" />
            Threads Ready for Follow-Up (3+ Days Without Reply)
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {followUpQueue.map((item, idx) => (
              <button
                key={`${item.agencyId}-${item.toEmail}-${idx}`}
                type="button"
                onClick={() => onSelectAgency(item.agencyId)}
                className="text-left bg-slate-950/70 hover:bg-slate-900 border border-slate-800 rounded-xl p-3 flex items-center justify-between gap-3 cursor-pointer"
              >
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-white truncate">
                    {item.agencyName} &middot; <span className="font-mono text-slate-300">{item.toEmail}</span>
                  </div>
                  <div className="text-[11px] text-slate-400 truncate">{item.subject}</div>
                </div>
                <span className="px-2 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/30 text-[10px] font-mono shrink-0">
                  {item.daysSinceSent}d ago
                </span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
