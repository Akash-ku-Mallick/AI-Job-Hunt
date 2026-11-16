"use client";

import { useState } from "react";
import { Loader2, Plus, X } from "lucide-react";
import toast from "react-hot-toast";
import Link from "next/link";
import {
  ProspectFilters,
  useCreateCampaignMutation,
  useEnrollProspectsMutation,
  useGetCampaignsQuery,
} from "@/lib/store/api/campaignsApi";
import { DarkSelect } from "@/components/ui/DarkSelect";
import { Btn, Field, getErrorMessage, inputCls } from "./ui";

/** Adds a selection to a campaign: explicit ids, or "all matching" (filter + excluded ids). */
export default function EnrollModal({ selection, count, onClose, onDone }: {
  selection: { contactIds: string[] } | { filter: ProspectFilters; excludeIds: string[] };
  count: number;
  onClose: () => void;
  onDone: () => void;
}) {
  const { data } = useGetCampaignsQuery();
  const campaigns = (data?.campaigns || []).filter((c) => ["draft", "active", "paused"].includes(c.status));
  const [campaignId, setCampaignId] = useState("");
  const [newName, setNewName] = useState("");
  const [enroll, { isLoading: enrolling }] = useEnrollProspectsMutation();
  const [create, { isLoading: creating }] = useCreateCampaignMutation();
  const [n] = useState(count); // the parent clears its selection on success
  const [result, setResult] = useState<{ enrolled: number; skipped: number; skippedReasons: Record<string, number>; capped: boolean } | null>(null);

  const submit = async () => {
    try {
      let id = campaignId;
      if (!id) {
        if (!newName.trim()) return toast.error("Pick a campaign or name a new one");
        id = (await create({ name: newName.trim() }).unwrap()).campaign._id;
      }
      const res = await enroll({ id, ...selection }).unwrap();
      setResult(res);
      setCampaignId(id);
      if (res.enrolled) toast.success(`${res.enrolled} added`);
      onDone();
    } catch (err) {
      toast.error(getErrorMessage(err, "Could not add them"));
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4" onClick={onClose}>
      <div className="w-full max-w-md max-h-[90vh] overflow-y-auto bg-slate-900 border border-slate-800 rounded-2xl p-4 sm:p-5 space-y-4 shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center">
          <h3 className="text-sm font-bold text-white">Add {n} prospect{n === 1 ? "" : "s"} to a campaign</h3>
          <button onClick={onClose} className="ml-auto p-2 -m-2 text-slate-500 hover:text-slate-200 cursor-pointer" aria-label="Close"><X size={16} /></button>
        </div>
        {result ? (
          <div className="space-y-3 text-sm">
            <p className="text-emerald-300 font-semibold">{result.enrolled} added.</p>
            {result.skipped > 0 && (
              <div className="text-xs text-slate-400 space-y-1">
                <p>{result.skipped} skipped:</p>
                <ul className="list-disc pl-5">
                  {Object.entries(result.skippedReasons).map(([r, n]) => <li key={r}>{n} · {r}</li>)}
                </ul>
              </div>
            )}
            {result.capped && <p className="text-xs text-amber-300">Only the first 2,000 matches were added. Run it again for the rest.</p>}
            <div className="flex gap-2 justify-end">
              <Link href={`/hr-pipeline/outreach/campaigns/${campaignId}`} className="px-3 py-2.5 sm:py-1.5 rounded-lg text-xs font-bold bg-emerald-600 text-white">Open campaign</Link>
              <Btn onClick={onClose}>Close</Btn>
            </div>
          </div>
        ) : (
          <>
            <Field label="Campaign">
              <DarkSelect
                instanceId="enroll-modal-campaign"
                value={campaignId}
                onChange={(val) => setCampaignId(val)}
                options={[
                  { value: "", label: "+ New campaign" },
                  ...campaigns.map((c) => ({ value: c._id, label: `${c.name} (${c.status})` })),
                ]}
              />
            </Field>
            {!campaignId && (
              <Field label="New campaign name" hint="It starts as a draft with a 4-step sequence you can edit before activating.">
                <input className={inputCls} value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="e.g. Bangalore HR - Backend roles" />
              </Field>
            )}
            <p className="text-[11px] text-slate-500">
              People without a verified email, on your do-not-contact list, or already in another active campaign are skipped.
            </p>
            <div className="flex justify-end gap-2">
              <Btn onClick={onClose}>Cancel</Btn>
              <Btn tone="primary" onClick={submit} disabled={enrolling || creating}>
                {enrolling || creating ? <Loader2 size={13} className="animate-spin" /> : <Plus size={13} />} Add
              </Btn>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
