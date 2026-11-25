"use client";

import React, { useState } from "react";
import { Loader2, PenLine, Save } from "lucide-react";
import { toast } from "react-hot-toast";
import { useGetWritingSamplesQuery, useSaveWritingSamplesMutation } from "@/lib/store/api/profileApi";

const MAX_SAMPLES = 5;
const MAX_CHARS = 2000;

/**
 * Up to 5 samples of the user's own writing (past emails, LinkedIn notes). The outreach writer reads one or two
 * of them per message and imitates the tone, never the content. All optional.
 */
export default function WritingSamplesConfigurator() {
  const { data, isLoading } = useGetWritingSamplesQuery();
  const [saveSamples, { isLoading: saving }] = useSaveWritingSamplesMutation();
  // null until the user edits: the saved samples are shown as-is, so no effect is needed to copy them into state
  const [edited, setEdited] = useState<string[] | null>(null);
  const saved = data?.samples || [];
  const samples = edited ?? Array.from({ length: MAX_SAMPLES }, (_, i) => saved[i] || "");
  const dirty = edited !== null;

  const filled = samples.filter((s) => s.trim()).length;

  const update = (index: number, value: string) => {
    setEdited(samples.map((s, i) => (i === index ? value.slice(0, MAX_CHARS) : s)));
  };

  const handleSave = async () => {
    try {
      await saveSamples({ samples: samples.map((s) => s.trim()).filter(Boolean) }).unwrap();
      setEdited(null);
      toast.success("Writing samples saved.");
    } catch (err) {
      toast.error((err as { data?: { error?: string } })?.data?.error ||"Failed to save writing samples.");
    }
  };

  return (
    <div className="bg-slate-900/80 border border-slate-800/80 rounded-3xl p-6 shadow-xl space-y-5">
      <div className="flex justify-between items-center border-b border-slate-800 pb-4 gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-amber-500/10 border border-amber-500/20 text-amber-400 flex items-center justify-center">
            <PenLine size={20} />
          </div>
          <div>
            <h2 className="text-lg font-bold text-white tracking-tight">Writing samples</h2>
            <p className="text-slate-400 text-xs mt-0.5">
              Optional. Paste up to {MAX_SAMPLES} messages you wrote yourself so AI-written outreach sounds like you.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={handleSave}
          disabled={saving || !dirty}
          className="bg-emerald-500 hover:bg-emerald-600 disabled:opacity-50 disabled:pointer-events-none text-slate-950 font-bold px-3 py-1.5 min-h-9 sm:min-h-0 rounded-xl text-xs flex items-center gap-1 transition-all active:scale-95 cursor-pointer shrink-0"
        >
          {saving ? <Loader2 className="w-3 h-3 animate-spin" /> : <Save size={12} />}
          Save
        </button>
      </div>

      {isLoading ? (
        <div className="flex items-center gap-2 text-xs text-slate-400">
          <Loader2 className="w-3.5 h-3.5 animate-spin" /> Loading samples...
        </div>
      ) : (
        <div className="space-y-3">
          {samples.map((sample, i) => (
            <div key={i} className="space-y-1">
              <div className="flex items-center justify-between">
                <label htmlFor={`writing-sample-${i}`} className="text-[11px] font-bold text-slate-400 uppercase tracking-wide">
                  Sample {i + 1}
                </label>
                <span className="text-[10px] font-mono text-slate-500">{sample.length} / {MAX_CHARS}</span>
              </div>
              <textarea
                id={`writing-sample-${i}`}
                rows={3}
                value={sample}
                onChange={(e) => update(i, e.target.value)}
                placeholder="A past email, LinkedIn note or message in your own words..."
                className="w-full bg-slate-950 border border-slate-800 hover:border-slate-700 focus:border-amber-500 rounded-xl p-3 text-xs text-white placeholder-slate-500 outline-none transition-all resize-y leading-relaxed"
              />
            </div>
          ))}
          <p className="text-[10px] text-slate-500 leading-relaxed">
            {filled} of {MAX_SAMPLES} filled. One or two are picked at random per message; only the tone is imitated, never the content.
          </p>
        </div>
      )}
    </div>
  );
}
