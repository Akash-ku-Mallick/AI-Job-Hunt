"use client";

import { use, useState } from "react";
import Link from "next/link";
import { Archive, ArrowLeft, Loader2, Pause, Play, Save, Send, Square, Trash2, Users } from "lucide-react";
import toast from "react-hot-toast";
import { Pagination } from "@/components/Pagination";
import { DarkSelect } from "@/components/ui/DarkSelect";
import {
  Campaign, CampaignSettings, CampaignStep,
  useAddSuppressionMutation, useGetCampaignQuery, useGetEnrollmentsQuery, useGetMailboxQuery, useGetOutreachWorkerStatusQuery, useGetSuppressionsQuery,
  useRemoveSuppressionMutation, useUpdateCampaignMutation, useUpdateEnrollmentMutation, useUpdateMailboxMutation,
} from "@/lib/store/api/campaignsApi";
import StepsEditor from "../../components/StepsEditor";
import { useConfirm } from "@/components/ui/ConfirmModalProvider";
import { Btn, Card, Empty, Field, StateBadge, formatDateTime, formatRelative, getErrorMessage, inputCls } from "../../components/ui";

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const TIMEZONES = ["Asia/Kolkata", "UTC", "Asia/Dubai", "Asia/Singapore", "Europe/London", "Europe/Berlin", "America/New_York", "America/Los_Angeles"];
const STATE_FILTERS = [["", "All"], ["active", "In sequence"], ["awaiting_approval", "Needs review"], ["replied", "Replied"],
  ["completed", "No reply"], ["bounced", "Bounced"], ["stopped", "Stopped"], ["failed", "Failed"]];

type Tab = "sequence" | "settings" | "contacts";

export default function CampaignPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { data, isLoading, isError } = useGetCampaignQuery(id, { pollingInterval: 30_000, skipPollingIfUnfocused: true });
  const { data: workerStatus } = useGetOutreachWorkerStatusQuery();
  const [update, { isLoading: saving }] = useUpdateCampaignMutation();
  const [tab, setTab] = useState<Tab>("sequence");
  const [edit, setEdit] = useState<Pick<Campaign, "name" | "goal" | "steps" | "settings"> | null>(null);
  const confirm = useConfirm();

  // the form shows the server copy until the first change; `edit` holds unsaved changes
  const c = data?.campaign;
  const form = edit || (c ? { name: c.name, goal: c.goal, steps: c.steps, settings: c.settings } : null);
  const dirty = edit !== null;

  if (isLoading) return <p className="text-sm text-slate-400">Loading…</p>;
  if (isError || !c || !form) return <p className="text-sm text-rose-300">Campaign not found.</p>;

  const patch = (p: Partial<typeof form>) => setEdit({ ...form, ...p });
  const setS = (p: Partial<CampaignSettings>) => patch({ settings: { ...form.settings, ...p } });

  const save = async () => {
    try {
      await update({ id, ...form }).unwrap();
      setEdit(null);
      toast.success("Saved");
    } catch (err) {
      toast.error(getErrorMessage(err, "Could not save"));
    }
  };
  const setStatus = async (status: Campaign["status"]) => {
    if (status === "archived") {
      const ok = await confirm({
        title: "Archive Campaign",
        description: "Archive this campaign? Contacts still in the sequence will be stopped. This action cannot be undone.",
        confirmText: "Archive Campaign",
        variant: "warning",
      });
      if (!ok) return;
    }
    try {
      if (dirty) await update({ id, ...form }).unwrap();
      await update({ id, status }).unwrap();
      setEdit(null);
      toast.success(
        status === "active"
          ? workerStatus?.schedulerOnline
            ? "Campaign is live: the scheduler picks it up within 30 seconds"
            : "Campaign activated — click 'Start scheduler' above to begin sending (no job scraping)"
          : `Campaign ${status}`
      );
    } catch (err) {
      toast.error(getErrorMessage(err, "Could not change the status"));
    }
  };

  const st = data.states || {};
  const inSeq = (st.scheduled || 0) + (st.awaiting_approval || 0) + (st.sending || 0) + (st.paused_ooo || 0);
  const readOnly = c.status === "archived";

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-3">
        <Link href="/hr-pipeline/outreach/campaigns" className="text-slate-500 hover:text-slate-200" aria-label="Back"><ArrowLeft size={16} /></Link>
        <input className="bg-transparent text-lg font-bold text-white border-b border-transparent focus:border-slate-700 focus:outline-none min-w-0 flex-1 max-w-md"
          value={form.name} onChange={(e) => patch({ name: e.target.value })} disabled={readOnly} aria-label="Campaign name" />
        <span className="px-2 py-0.5 rounded-md text-[10px] font-bold border border-slate-700 bg-slate-800 text-slate-300 capitalize">{c.status}</span>
        <span className="ml-auto flex flex-wrap gap-2">
          {dirty && <Btn tone="primary" onClick={save} disabled={saving}>{saving ? <Loader2 size={12} className="animate-spin" /> : <Save size={12} />} Save changes</Btn>}
          {dirty && <Btn onClick={() => setEdit(null)}>Discard</Btn>}
          {(c.status === "draft" || c.status === "paused") && <Btn tone="primary" onClick={() => setStatus("active")}><Play size={12} /> {c.status === "draft" ? "Activate" : "Resume"}</Btn>}
          {c.status === "active" && <Btn onClick={() => setStatus("paused")}><Pause size={12} /> Pause</Btn>}
          {c.status !== "archived" && <Btn tone="danger" onClick={() => setStatus("archived")}><Archive size={12} /> Archive</Btn>}
        </span>
      </div>

      <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
        {[["Contacts", c.stats?.enrolled || 0], ["In sequence", inSeq], ["Needs review", st.awaiting_approval || 0],
          ["Sent", c.stats?.sent || 0], ["Replies", c.stats?.replied || 0], ["Bounced", c.stats?.bounced || 0]].map(([l, v]) => (
          <div key={l as string} className="bg-slate-900/80 border border-slate-800 rounded-xl py-2 text-center">
            <p className="text-lg font-bold tabular-nums">{v}</p><p className="text-[10px] text-slate-500">{l}</p>
          </div>
        ))}
      </div>
      {c.status === "draft" && (
        <p className="text-xs text-slate-400">Draft: nothing is sent until you activate it. Add people from the <Link className="text-emerald-300 underline" href="/hr-pipeline/outreach/prospects">Prospects</Link> tab.</p>
      )}
      {(st.awaiting_approval || 0) > 0 && (
        <p className="text-xs text-amber-300">{st.awaiting_approval} emails are waiting for your review in the <Link className="underline" href="/hr-pipeline/outreach/inbox?view=approvals">Inbox</Link>.</p>
      )}

      <div className="flex gap-1 border-b border-slate-800 overflow-x-auto">
        {(["sequence", "settings", "contacts"] as Tab[]).map((t) => (
          <button key={t} onClick={() => setTab(t)} className={`px-3 py-3 sm:py-2 text-xs font-bold capitalize border-b-2 -mb-px cursor-pointer ${tab === t ? "border-emerald-400 text-emerald-300" : "border-transparent text-slate-400 hover:text-slate-200"}`}>{t}</button>
        ))}
      </div>

      {tab === "sequence" && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
          <div className="xl:col-span-4">
            <Card title="What you are pitching">
              <div className="space-y-3">
                <Field label="Role"><input className={inputCls} value={form.goal.role} onChange={(e) => patch({ goal: { ...form.goal, role: e.target.value } })} placeholder="e.g. Backend Engineer" /></Field>
                <Field label="Context for the AI" hint="What you want, where, notice period, what to highlight. The AI only uses facts from here and your resume.">
                  <textarea rows={6} className={inputCls} value={form.goal.pitch} onChange={(e) => patch({ goal: { ...form.goal, pitch: e.target.value } })}
                    placeholder="Looking for backend / full stack roles in Bangalore or remote. Immediate joiner. Highlight the FastAPI + MongoDB work." />
                </Field>
              </div>
            </Card>
          </div>
          <div className="xl:col-span-8">
            <Card title="Sequence" icon={Send}>
              <StepsEditor steps={form.steps} onChange={(steps: CampaignStep[]) => patch({ steps })} />
            </Card>
          </div>
        </div>
      )}

      {tab === "settings" && (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-5 items-start">
          <Card title="Sending">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Field label="Emails per day (this campaign)"><input type="number" min={1} max={200} className={inputCls} value={form.settings.dailyCap} onChange={(e) => setS({ dailyCap: Number(e.target.value) })} /></Field>
              <Field label="Time zone">
                <DarkSelect
                  instanceId="campaign-settings-timezone"
                  value={form.settings.timezone}
                  onChange={(val) => setS({ timezone: val })}
                  options={[...new Set([form.settings.timezone, ...TIMEZONES])].map((z) => ({
                    value: z,
                    label: z,
                  }))}
                />
              </Field>
              <Field label="From"><input type="time" className={inputCls} value={form.settings.window.start} onChange={(e) => setS({ window: { ...form.settings.window, start: e.target.value } })} /></Field>
              <Field label="Until"><input type="time" className={inputCls} value={form.settings.window.end} onChange={(e) => setS({ window: { ...form.settings.window, end: e.target.value } })} /></Field>
            </div>
            <div className="flex flex-wrap gap-1.5 mt-3">
              {DAYS.map((d, i) => {
                const on = form.settings.window.days.includes(i + 1);
                return (
                  <button key={d} onClick={() => setS({ window: { ...form.settings.window, days: on ? form.settings.window.days.filter((x) => x !== i + 1) : [...form.settings.window.days, i + 1].sort() } })}
                    className={`px-2.5 py-2 sm:py-1 rounded-lg text-xs font-bold border cursor-pointer ${on ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/40" : "bg-slate-950 text-slate-500 border-slate-800"}`}>{d}</button>
                );
              })}
            </div>
            <p className="text-[11px] text-slate-500 mt-2">Emails go out only inside this window, spaced by your mailbox gap. Overdue emails after downtime are not sent in a burst.</p>
          </Card>
          <Card title="Review and safety">
            <div className="space-y-3">
              <Field label="Review drafts before sending">
                <DarkSelect
                  instanceId="campaign-settings-approval"
                  value={form.settings.approval}
                  onChange={(val) => setS({ approval: val as CampaignSettings["approval"] })}
                  options={[
                    { value: "review_first_n", label: "Review the first few, then send automatically" },
                    { value: "review_all", label: "Review every email" },
                    { value: "auto", label: "Send automatically" },
                  ]}
                />
              </Field>
              {form.settings.approval === "review_first_n" && (
                <Field label="How many to review first"><input type="number" min={0} max={100} className={inputCls} value={form.settings.reviewFirstN} onChange={(e) => setS({ reviewFirstN: Number(e.target.value) })} /></Field>
              )}
              <Field label="Write follow-up drafts this many minutes early" hint="So you can review them before they are due.">
                <input type="number" min={0} max={2880} className={inputCls} value={form.settings.draftLeadMinutes} onChange={(e) => setS({ draftLeadMinutes: Number(e.target.value) })} />
              </Field>
              {([["requireVerified", "Only add people with a verified email"], ["stopOnCompanyReply", "Stop everyone at a company when one of them replies"],
                ["attachResume", "Attach my resume to the first email"]] as [keyof CampaignSettings, string][]).map(([k, label]) => (
                <label key={k} className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                  <input type="checkbox" checked={Boolean(form.settings[k])} onChange={(e) => setS({ [k]: e.target.checked } as any)} /> {label}
                </label>
              ))}
            </div>
          </Card>
          <MailboxCard />
          <SuppressionsCard />
        </div>
      )}

      {tab === "contacts" && <Contacts campaignId={id} totalSteps={c.steps.length} />}
    </div>
  );
}

function Contacts({ campaignId, totalSteps }: { campaignId: string; totalSteps: number }) {
  const [state, setState] = useState("");
  const [page, setPage] = useState(1);
  const { data, isFetching } = useGetEnrollmentsQuery({ id: campaignId, state, page }, { pollingInterval: 30_000, skipPollingIfUnfocused: true });
  const [act] = useUpdateEnrollmentMutation();
  const rows = data?.enrollments || [];
  const run = async (enrollmentId: string, action: "stop" | "send_now") => {
    try {
      await act({ campaignId, enrollmentId, action }).unwrap();
      toast.success(action === "stop" ? "Stopped" : "Queued: it goes out at the next free slot");
    } catch (err) {
      toast.error(getErrorMessage(err, "Could not update"));
    }
  };
  return (
    <Card title="Contacts" icon={Users} actions={isFetching ? <Loader2 size={13} className="animate-spin text-slate-500" /> : null}>
      <div className="flex flex-wrap gap-1.5 mb-3">
        {STATE_FILTERS.map(([v, l]) => (
          <button key={v} onClick={() => { setState(v); setPage(1); }}
            className={`px-2.5 py-2 sm:py-1 rounded-lg text-[11px] font-bold border cursor-pointer ${state === v ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/40" : "bg-slate-950 text-slate-400 border-slate-800"}`}>{l}</button>
        ))}
      </div>
      {rows.length === 0 ? <Empty>No contacts here.</Empty> : (
        <div className="overflow-x-auto">
          <table className="w-full text-xs min-w-[760px]">
            <thead className="text-[10px] uppercase tracking-wider text-slate-500">
              <tr><th className="text-left py-1">Person</th><th className="text-left">Email</th><th className="text-left">State</th><th className="text-left">Step</th><th className="text-left">Next</th><th className="text-left">Note</th><th /></tr>
            </thead>
            <tbody>
              {rows.map((e) => (
                <tr key={e._id} className="border-t border-slate-800/70">
                  <td className="py-2 max-w-[200px]"><p className="font-semibold text-slate-200 truncate">{[e.contact.firstName, e.contact.lastName].filter(Boolean).join(" ")}</p>
                    <p className="text-[10px] text-slate-500 truncate">{e.contact.company}</p></td>
                  <td className="text-slate-300 max-w-[200px] truncate">{e.toEmail}</td>
                  <td><StateBadge state={e.state} /></td>
                  <td className="tabular-nums text-slate-400">{Math.min(e.stepIndex + (e.active ? 1 : 0), totalSteps)}/{totalSteps}</td>
                  <td className="text-slate-400" title={formatDateTime(e.nextRunAt)}>{e.active && e.nextRunAt ? formatRelative(e.nextRunAt) : e.state === "paused_ooo" ? `back ${formatRelative(e.resumeAt)}` : "—"}</td>
                  <td className="text-[11px] text-slate-500 max-w-[220px] truncate" title={e.lastError || e.stoppedReason || ""}>{e.lastError || e.stoppedReason || ""}</td>
                  <td className="text-right whitespace-nowrap">
                    {e.state === "scheduled" && <button onClick={() => run(e._id, "send_now")} className="p-2 sm:p-1 text-slate-500 hover:text-emerald-300 cursor-pointer" title="Send this step now (still within caps)"><Send size={13} /></button>}
                    {["scheduled", "awaiting_approval", "paused_ooo"].includes(e.state) && <button onClick={() => run(e._id, "stop")} className="p-2 sm:p-1 text-slate-500 hover:text-rose-300 cursor-pointer" title="Stop the sequence for this person"><Square size={13} /></button>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {(data?.total || 0) > 25 && (
        <div className="mt-3"><Pagination currentPage={page} totalPages={data?.totalPages || 1} totalItems={data?.total || 0} pageSize={25} onPageChange={setPage} itemLabel="contacts" /></div>
      )}
    </Card>
  );
}

function MailboxCard() {
  const { data } = useGetMailboxQuery();
  const [save, { isLoading }] = useUpdateMailboxMutation();
  const m = data?.mailbox;
  const [v, setV] = useState<{ dailyCap: number; minGapSec: number; maxGapSec: number } | null>(null);
  if (!m) return <Card title="Mailbox"><p className="text-xs text-amber-300">{data?.error || "No sending email yet."} <Link href="/profile" className="underline">Set it up on Profile</Link>.</p></Card>;
  const val = v || m.limits;
  return (
    <Card title={`Mailbox · ${m.email}`} actions={<span className="text-[11px] text-slate-500">{m.sentToday}/{m.limits.dailyCap} today</span>}>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <Field label="Max per day" hint="All campaigns together"><input type="number" className={inputCls} value={val.dailyCap} onChange={(e) => setV({ ...val, dailyCap: Number(e.target.value) })} /></Field>
        <Field label="Min gap (s)"><input type="number" className={inputCls} value={val.minGapSec} onChange={(e) => setV({ ...val, minGapSec: Number(e.target.value) })} /></Field>
        <Field label="Max gap (s)"><input type="number" className={inputCls} value={val.maxGapSec} onChange={(e) => setV({ ...val, maxGapSec: Number(e.target.value) })} /></Field>
      </div>
      <p className="text-[11px] text-slate-500 mt-2">Keep a new Gmail account at 20-40 cold emails a day. Replies are read by IMAP{m.sync?.lastSyncAt ? `, last checked ${formatRelative(m.sync.lastSyncAt)}` : ""}.
        {m.sync?.lastError && <span className="text-rose-300"> Reply sync error: {m.sync.lastError}</span>}</p>
      <div className="flex flex-wrap gap-2 mt-3">
        <Btn tone="primary" disabled={!v || isLoading} onClick={async () => { try { await save(val).unwrap(); setV(null); toast.success("Mailbox limits saved"); } catch (err) { toast.error(getErrorMessage(err, "Could not save")); } }}><Save size={12} /> Save limits</Btn>
        <Btn onClick={async () => { await save({ status: m.status === "paused" ? "active" : "paused" }); }}>{m.status === "paused" ? <><Play size={12} /> Resume sending</> : <><Pause size={12} /> Pause all sending</>}</Btn>
      </div>
    </Card>
  );
}

function SuppressionsCard() {
  const { data } = useGetSuppressionsQuery();
  const [add] = useAddSuppressionMutation();
  const [remove] = useRemoveSuppressionMutation();
  const [value, setValue] = useState("");
  const items = data?.items || [];
  return (
    <Card title="Do-not-contact list">
      <div className="flex gap-2">
        <input className={inputCls} placeholder="email@company.com or company.com" value={value} onChange={(e) => setValue(e.target.value)} />
        <Btn onClick={async () => { try { await add({ value }).unwrap(); setValue(""); } catch (err) { toast.error(getErrorMessage(err, "Could not add")); } }} disabled={!value.trim()}>Add</Btn>
      </div>
      <p className="text-[11px] text-slate-500 mt-2">Opt-outs and “not interested” replies land here automatically. Hard bounces are blocked for everyone.</p>
      <ul className="mt-2 max-h-48 overflow-y-auto divide-y divide-slate-800/70">
        {items.map((s) => (
          <li key={s._id} className="flex items-center gap-2 py-1.5 text-xs">
            <span className="text-slate-200 truncate">{s.email || `@${s.domain}`}</span>
            <span className="text-[10px] text-slate-500">{s.reason}</span>
            <button className="ml-auto p-2 sm:p-1 text-slate-600 hover:text-rose-300 cursor-pointer" onClick={() => remove(s._id)} aria-label="Remove"><Trash2 size={12} /></button>
          </li>
        ))}
      </ul>
    </Card>
  );
}
