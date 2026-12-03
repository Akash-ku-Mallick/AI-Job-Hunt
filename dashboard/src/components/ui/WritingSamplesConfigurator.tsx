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
    <div className="bg-[#121622] border border-white/[0.08] rounded-2xl p-5 sm:p-6 space-y-5">
      <div className="flex justify-between items-center border-b border-white/[0.06] pb-4 gap-3">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-[#1a1f2e] border border-white/[0.08] text-[#a3a9b8] flex items-center justify-center shrink-0">
            <PenLine size={17} strokeWidth={1.5} />
          </div>
          <div>
            <h2 className="text-[15px] font-semibold text-[#eef0f5]">Writing samples</h2>
            <p className="text-[#7a8296] text-xs mt-0.5">
              Optional. Paste up to {MAX_SAMPLES} messages you wrote so AI-drafted outreach matches your tone.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={handleSave}
          disabled={saving || !dirty}
          className="bg-blue-600 hover:bg-blue-500 disabled:opacity-50 disabled:pointer-events-none text-white font-medium px-3 py-1.5 min-h-9 sm:min-h-0 rounded-lg text-xs flex items-center gap-1.5 transition-colors cursor-pointer shrink-0"
        >
          {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save size={13} strokeWidth={1.5} />}
          Save
        </button>
      </div>

      {isLoading ? (
        <div className="flex items-center gap-2 text-xs font-mono text-[#7a8296]">
          <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-400" /> Loading samples
        </div>
      ) : (
        <div className="space-y-3">
          {samples.map((sample, i) => (
            <div key={i} className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label htmlFor={`writing-sample-${i}`} className="text-xs font-medium text-[#a3a9b8]">
                  Sample {i + 1}
                </label>
                <span className="text-[11px] font-mono tabular-nums text-[#7a8296]">{sample.length} / {MAX_CHARS}</span>
              </div>
              <textarea
                id={`writing-sample-${i}`}
                rows={3}
                value={sample}
                onChange={(e) => update(i, e.target.value)}
                placeholder="Past email, LinkedIn note, or message in your own voice"
                className="w-full bg-[#0d1018] border border-white/[0.08] hover:border-white/[0.14] focus:border-blue-500/60 rounded-xl p-3 text-xs text-[#eef0f5] placeholder-[#7a8296] outline-none transition-colors resize-y leading-relaxed"
              />
            </div>
          ))}
          <p className="text-xs text-[#7a8296] leading-relaxed tabular-nums">
            {filled} of {MAX_SAMPLES} filled. One or two are sampled per message to match tone without copying content.
          </p>
        </div>
      )}
    </div>
  );
}
