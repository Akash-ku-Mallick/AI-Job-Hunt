"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Loader2, Megaphone, Plus } from "lucide-react";
import toast from "react-hot-toast";
import { useCreateCampaignMutation, useGetCampaignsQuery } from "@/lib/store/api/campaignsApi";
import { Btn, Card, Empty, Field, getErrorMessage, inputCls } from "../components/ui";

const STATUS_CLS: Record<string, string> = {
  draft: "bg-slate-800 text-slate-300 border-slate-700",
  active: "bg-emerald-500/15 text-emerald-300 border-emerald-500/40",
  paused: "bg-amber-500/10 text-amber-300 border-amber-500/30",
  completed: "bg-sky-500/10 text-sky-300 border-sky-500/30",
  archived: "bg-slate-900 text-slate-500 border-slate-800",
};

export default function CampaignsPage() {
  const router = useRouter();
  const [showArchived, setShowArchived] = useState(false);
  const { data, isLoading } = useGetCampaignsQuery({ archived: showArchived });
  const [create, { isLoading: creating }] = useCreateCampaignMutation();
  const [name, setName] = useState("");
  const [role, setRole] = useState("");

  const onCreate = async () => {
    if (!name.trim()) return toast.error("Give the campaign a name");
    try {
      const { campaign } = await create({ name: name.trim(), goal: { role: role.trim(), pitch: "" } }).unwrap();
      router.push(`/hr-pipeline/outreach/campaigns/${campaign._id}`);
    } catch (err) {
      toast.error(getErrorMessage(err, "Could not create the campaign"));
    }
  };

  const campaigns = data?.campaigns || [];
  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      <div className="lg:col-span-8 space-y-3">
        <div className="flex items-center">
          <h2 className="text-sm font-bold text-white">Your campaigns</h2>
          <label className="ml-auto flex items-center gap-1.5 text-xs text-slate-400 cursor-pointer">
            <input type="checkbox" checked={showArchived} onChange={(e) => setShowArchived(e.target.checked)} /> Show archived
          </label>
        </div>
        {isLoading ? <p className="text-sm text-slate-400">Loading…</p> : campaigns.length === 0 ? (
          <Empty>No campaigns yet. Create one, or add prospects from the Prospects tab.</Empty>
        ) : campaigns.map((c) => {
          const s = c.stats || {};
          const st = c.states || {};
          const inSeq = (st.scheduled || 0) + (st.awaiting_approval || 0) + (st.sending || 0) + (st.paused_ooo || 0);
          return (
            <Link key={c._id} href={`/hr-pipeline/outreach/campaigns/${c._id}`}
              className="block bg-slate-900/80 border border-slate-800/80 hover:border-emerald-500/40 rounded-2xl p-4 transition-colors">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <Megaphone size={15} className="text-emerald-400" />
                <span className="font-bold text-slate-100 break-words min-w-0">{c.name}</span>
                <span className={`px-2 py-0.5 rounded-md text-[10px] font-bold border capitalize ${STATUS_CLS[c.status]}`}>{c.status}</span>
                {(st.awaiting_approval || 0) > 0 && <span className="text-[10px] text-amber-300">{st.awaiting_approval} to review</span>}
                <span className="sm:ml-auto w-full sm:w-auto text-[11px] text-slate-500">{c.steps.length} steps · cap {c.settings.dailyCap}/day</span>
              </div>
              {c.goal?.role && <p className="text-xs text-slate-400 mt-1">{c.goal.role}</p>}
              <div className="mt-3 grid grid-cols-5 gap-2 text-center">
                {[["Contacts", s.enrolled || 0], ["In sequence", inSeq], ["Sent", s.sent || 0], ["Replies", s.replied || 0], ["Bounced", s.bounced || 0]].map(([l, v]) => (
                  <div key={l as string} className="bg-slate-950/60 rounded-lg py-1.5">
                    <p className="text-sm font-bold tabular-nums text-slate-100">{v}</p>
                    <p className="text-[10px] text-slate-500">{l}</p>
                  </div>
                ))}
              </div>
            </Link>
          );
        })}
      </div>
      <div className="lg:col-span-4">
        <Card title="New campaign" icon={Plus}>
          <div className="space-y-3">
            <Field label="Name"><input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Pune startups - React roles" /></Field>
            <Field label="Role you are after" hint="The AI writer pitches this role to each person.">
              <input className={inputCls} value={role} onChange={(e) => setRole(e.target.value)} placeholder="e.g. Full Stack Developer" />
            </Field>
            <p className="text-[11px] text-slate-500">Starts as a draft with 4 steps: the first email, then follow-ups after 3, 4 and 7 business days. Edit everything before you activate it.</p>
            <Btn tone="primary" className="w-full" onClick={onCreate} disabled={creating}>
              {creating ? <Loader2 size={13} className="animate-spin" /> : <Plus size={13} />} Create
            </Btn>
          </div>
        </Card>
      </div>
    </div>
  );
}
