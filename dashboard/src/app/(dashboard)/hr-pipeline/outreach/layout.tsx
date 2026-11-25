"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import toast from "react-hot-toast";
import { BarChart3, Inbox, Loader2, Megaphone, Play, Send, Users } from "lucide-react";
import PageHeader from "@/components/ui/PageHeader";
import { useGetInboxQuery, useGetMailboxQuery, useRunOutreachNowMutation } from "@/lib/store/api/campaignsApi";
import { getErrorMessage } from "./components/ui";

const BASE = "/hr-pipeline/outreach";
const TABS = [
  { href: BASE, label: "Overview", icon: BarChart3 },
  { href: `${BASE}/prospects`, label: "Prospects", icon: Users },
  { href: `${BASE}/campaigns`, label: "Campaigns", icon: Megaphone },
  { href: `${BASE}/inbox`, label: "Inbox", icon: Inbox },
];

export default function OutreachLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { data: mbox } = useGetMailboxQuery();
  const { data: inbox } = useGetInboxQuery({ view: "replies" }, { pollingInterval: 60_000, skipPollingIfUnfocused: true });
  const [runNow, { isLoading: running }] = useRunOutreachNowMutation();
  const counts = inbox?.counts;
  const badge = (counts?.unread || 0) + (counts?.approvals || 0) + (counts?.tasks || 0);

  const onRun = async () => {
    try {
      const res = await runNow().unwrap();
      if (!res.success) throw new Error(res.error);
      const o = res.outcomes || {};
      const parts = Object.entries(o).map(([k, v]) => `${v} ${k}`);
      toast.success(parts.length ? `Processed: ${parts.join(", ")}` : "Nothing was due");
    } catch (err) {
      toast.error(getErrorMessage(err, (err as Error)?.message || "Run failed"));
    }
  };

  const mailbox = mbox?.mailbox;
  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 font-sans antialiased">
      <PageHeader
        title="Cold Outreach"
        icon={Send}
        description="Email sequences to HR prospects, sent from your own mailbox. Follow-ups stop the moment someone replies."
        actions={
          <>
            {mailbox ? (
              <span className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] border border-slate-800 bg-slate-900 text-slate-300"
                title={mailbox.sync?.lastError ? `Reply sync error: ${mailbox.sync.lastError}` : "Sender mailbox"}>
                <span className={`w-1.5 h-1.5 rounded-full ${mailbox.status === "paused" ? "bg-amber-400" : mailbox.sync?.lastError ? "bg-rose-400" : "bg-emerald-400"}`} />
                {mailbox.email} · {mailbox.sentToday}/{mailbox.limits.dailyCap} today
              </span>
            ) : (
              <Link href="/profile" className="text-[11px] text-amber-300 underline">Set up your sending email</Link>
            )}
            <button onClick={onRun} disabled={running}
              title="Read replies and send what is due now (the worker does this every 30 seconds)"
              className="inline-flex items-center gap-1.5 px-3 py-2.5 sm:py-1.5 rounded-lg text-xs font-bold bg-emerald-600 hover:bg-emerald-500 text-white disabled:opacity-50 cursor-pointer">
              {running ? <Loader2 size={13} className="animate-spin" /> : <Play size={13} />} Process now
            </button>
          </>
        }
      >
        <nav className="flex gap-1 -mb-px overflow-x-auto">
          {TABS.map((t) => {
            const active = t.href === BASE ? pathname === BASE : pathname.startsWith(t.href);
            return (
              <Link key={t.href} href={t.href}
                className={`flex items-center gap-1.5 px-3 py-3 sm:py-2.5 text-xs font-bold border-b-2 whitespace-nowrap transition-colors ${
                  active ? "border-emerald-400 text-emerald-300" : "border-transparent text-slate-400 hover:text-slate-200"}`}>
                <t.icon size={14} /> {t.label}
                {t.label === "Inbox" && badge > 0 && (
                  <span className="ml-0.5 text-[10px] font-mono px-1.5 rounded-full bg-emerald-500/20 text-emerald-300">{badge}</span>
                )}
              </Link>
            );
          })}
        </nav>
      </PageHeader>
      <div className="p-4 sm:p-6 lg:p-8">
        <div className="max-w-7xl mx-auto">{children}</div>
      </div>
    </div>
  );
}
