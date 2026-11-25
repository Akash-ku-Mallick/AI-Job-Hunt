"use client";

import { useState } from "react";
import Link from "next/link";
import { BarChart3, Layers, Mail, MessageSquareReply } from "lucide-react";
import { useGetOutreachAnalyticsQuery } from "@/lib/store/api/campaignsApi";
import { Card, Empty, LabelBadge, Stat, formatRelative } from "./components/ui";

const RANGES = [7, 30, 90];

/** One series per chart (no legend needed): bars with a hover tooltip and a hidden data table. */
function DailyBars({ rows, field, title, barClass }: {
  rows: { date: string; sent: number; replied: number; bounced: number }[];
  field: "sent" | "replied";
  title: string;
  barClass: string;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(1, ...rows.map((r) => r[field]));
  const total = rows.reduce((a, r) => a + r[field], 0);
  return (
    <div className="space-y-2">
      <div className="flex items-baseline justify-between">
        <p className="text-xs font-bold text-slate-300">{title}</p>
        <p className="text-[11px] text-slate-500 tabular-nums">
          {hover !== null ? `${rows[hover].date}: ${rows[hover][field]}` : `${total} total${total ? ` · peak ${max}` : ""}`}
        </p>
      </div>
      <div className="relative h-28 flex items-end gap-[2px] border-b border-slate-800" onMouseLeave={() => setHover(null)} role="img"
        aria-label={`${title} per day, ${total} in total`}>
        {rows.map((r, i) => (
          <div key={r.date} className="flex-1 h-full flex items-end cursor-default" onMouseEnter={() => setHover(i)}>
            <div className={`w-full rounded-t-[4px] ${barClass} ${hover === i ? "opacity-100" : "opacity-80"}`}
              style={{ height: r[field] ? `${Math.max(4, (r[field] / max) * 100)}%` : "0%" }} />
          </div>
        ))}
      </div>
      <div className="flex justify-between text-[10px] text-slate-600 tabular-nums">
        <span>{rows[0]?.date}</span><span>{rows[rows.length - 1]?.date}</span>
      </div>
      <table className="sr-only">
        <caption>{title}</caption>
        <tbody>{rows.map((r) => <tr key={r.date}><td>{r.date}</td><td>{r[field]}</td></tr>)}</tbody>
      </table>
    </div>
  );
}

export default function OutreachOverview() {
  const [days, setDays] = useState(30);
  const { data, isLoading, isError } = useGetOutreachAnalyticsQuery({ days }, { pollingInterval: 60_000, skipPollingIfUnfocused: true });

  if (isLoading) return <p className="text-sm text-slate-400">Loading…</p>;
  if (isError || !data) return <p className="text-sm text-rose-300">Could not load outreach numbers.</p>;
  const t = data.totals;
  const noData = !t.sent && !t.enrolled;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-2">
        {RANGES.map((r) => (
          <button key={r} onClick={() => setDays(r)}
            className={`px-3 py-2.5 sm:py-1.5 rounded-lg text-xs font-bold border cursor-pointer ${days === r
              ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/40" : "bg-slate-950 text-slate-400 border-slate-800 hover:text-slate-200"}`}>
            Last {r} days
          </button>
        ))}
        {data.mailbox && (
          <span className="ml-auto text-[11px] text-slate-500">
            Replies checked {formatRelative(data.mailbox.lastSyncAt)}
            {data.mailbox.syncError && <span className="text-rose-300"> · sync error: {data.mailbox.syncError}</span>}
          </span>
        )}
      </div>

      {noData ? (
        <Empty>
          No outreach yet. Pick people on the <Link href="/hr-pipeline/outreach/prospects" className="text-emerald-300 underline">Prospects</Link> tab
          and add them to a <Link href="/hr-pipeline/outreach/campaigns" className="text-emerald-300 underline">campaign</Link>.
        </Empty>
      ) : (
        <>
          <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
            <Stat label="Emails sent" value={t.sent} sub={`${data.mailbox?.sentToday ?? 0}/${data.mailbox?.dailyCap ?? "—"} today`} />
            <Stat label="Delivered" value={t.delivered} sub={`${data.rates.bounce}% bounced`} />
            <Stat label="Replies" value={t.replied} sub={`${data.rates.reply}% reply rate`} tone="text-emerald-300" />
            <Stat label="Positive" value={t.positive} sub={`${data.rates.positive}% of delivered`} tone="text-emerald-300" />
            <Stat label="In sequence" value={t.activeNow} sub={`${t.enrolled} added in range`} />
            <Stat label="Opted out" value={t.unsubscribed} sub={`${t.ooo} out of office`} />
          </div>

          <Card title="Activity" icon={BarChart3}>
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <DailyBars rows={data.daily} field="sent" title="Emails sent per day" barClass="bg-emerald-500" />
              <DailyBars rows={data.daily} field="replied" title="Replies per day" barClass="bg-sky-400" />
            </div>
          </Card>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <Card title="Which step gets replies" icon={Layers}>
              {data.steps.length === 0 ? <Empty>No emails sent in this range.</Empty> : (
                <table className="w-full text-xs">
                  <thead className="text-slate-500 text-[10px] uppercase tracking-wider">
                    <tr><th className="text-left py-1">Step</th><th className="text-right">Sent</th><th className="text-right">Replies</th><th className="text-right">Reply rate</th></tr>
                  </thead>
                  <tbody>
                    {data.steps.map((s) => (
                      <tr key={s.step} className="border-t border-slate-800/80">
                        <td className="py-2 text-slate-300">{s.step === 0 ? "First email" : `Follow-up ${s.step}`}</td>
                        <td className="text-right tabular-nums text-slate-200">{s.sent}</td>
                        <td className="text-right tabular-nums text-slate-200">{s.replied}</td>
                        <td className="text-right tabular-nums text-slate-400">{s.sent ? Math.round((s.replied / s.sent) * 100) : 0}%</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </Card>
            <Card title="What people replied" icon={MessageSquareReply}>
              {Object.keys(data.labels).length === 0 ? <Empty>No replies yet.</Empty> : (
                <ul className="space-y-2">
                  {Object.entries(data.labels).sort((a, b) => b[1] - a[1]).map(([label, n]) => (
                    <li key={label} className="flex items-center gap-3">
                      <span className="w-28"><LabelBadge label={label} /></span>
                      <span className="flex-1 h-2 rounded-full bg-slate-800 overflow-hidden">
                        <span className="block h-full bg-slate-400 rounded-full" style={{ width: `${(n / Math.max(1, t.replied)) * 100}%` }} />
                      </span>
                      <span className="w-8 text-right text-xs tabular-nums text-slate-300">{n}</span>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </div>
        </>
      )}

      <Card title="Campaigns" icon={Mail} actions={<Link href="/hr-pipeline/outreach/campaigns" className="text-xs text-emerald-300">Manage</Link>}>
        {data.campaigns.length === 0 ? <Empty>No campaigns yet.</Empty> : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs min-w-[560px]">
              <thead className="text-slate-500 text-[10px] uppercase tracking-wider">
                <tr><th className="text-left py-1">Campaign</th><th className="text-left">Status</th><th className="text-right">Contacts</th>
                  <th className="text-right">Sent</th><th className="text-right">Replies</th><th className="text-right">Positive</th><th className="text-right">Bounced</th></tr>
              </thead>
              <tbody>
                {data.campaigns.map((c) => (
                  <tr key={c._id} className="border-t border-slate-800/80">
                    <td className="py-2"><Link href={`/hr-pipeline/outreach/campaigns/${c._id}`} className="text-slate-200 hover:text-emerald-300 font-semibold">{c.name}</Link></td>
                    <td className="text-slate-400 capitalize">{c.status}</td>
                    <td className="text-right tabular-nums">{c.stats?.enrolled || 0}</td>
                    <td className="text-right tabular-nums">{c.stats?.sent || 0}</td>
                    <td className="text-right tabular-nums text-emerald-300">{c.stats?.replied || 0}</td>
                    <td className="text-right tabular-nums">{c.stats?.positive || 0}</td>
                    <td className="text-right tabular-nums text-slate-400">{c.stats?.bounced || 0}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
