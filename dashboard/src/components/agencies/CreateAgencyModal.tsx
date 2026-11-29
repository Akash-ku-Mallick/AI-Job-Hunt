"use client";

import { useState } from "react";
import { Building2, Loader2, Plus, X } from "lucide-react";
import toast from "react-hot-toast";
import type { AgencyRecord } from "@/lib/agencies/constants";
import { useCreateAgencyMutation } from "@/lib/store/api/agenciesApi";

interface CreateAgencyModalProps {
  onClose: () => void;
  onCreated: (agency: AgencyRecord) => void;
}

export default function CreateAgencyModal({
  onClose,
  onCreated,
}: CreateAgencyModalProps) {
  const [createAgency, { isLoading: saving }] = useCreateAgencyMutation();
  const [form, setForm] = useState({
    name: "",
    priority: 6,
    website: "",
    domains: "",
    registerUrl: "",
    jobsUrl: "",
    generalEmails: "",
    whatsapp: "",
    locations: "Chandigarh, Panchkula, Gurugram, Noida, Remote",
    targetRoles: "Full Stack Developer, MERN Developer, Software Engineer",
    expectedCtc: "₹11–12 LPA (negotiable)",
    strategyNote: "",
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) {
      toast.error("Agency name is required.");
      return;
    }
    try {
      const data = await createAgency(form).unwrap();
      toast.success(`Added ${data.agency.name}`);
      onCreated(data.agency);
      onClose();
    } catch (err: unknown) {
      const msg =
        (err as { data?: { error?: string } })?.data?.error ||
        (err instanceof Error ? err.message : "Failed to create agency");
      toast.error(msg);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl max-h-[90vh] overflow-y-auto bg-slate-900 border border-slate-800 rounded-3xl p-6 space-y-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 flex items-center justify-center">
              <Building2 size={18} />
            </div>
            <div>
              <h3 className="text-base font-bold text-white">Add Recruitment Agency</h3>
              <p className="text-xs text-slate-400">
                Shares the exact same HR roster, AI email inbox, notebook, and analytics tracker.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 text-slate-500 hover:text-slate-200 cursor-pointer"
          >
            <X size={16} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2 space-y-1">
              <label className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
                Agency Name *
              </label>
              <input
                type="text"
                required
                placeholder="e.g. Michael Page India"
                value={form.name}
                onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
              />
            </div>
            <div className="space-y-1">
              <label className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
                Priority Rank
              </label>
              <input
                type="number"
                min={1}
                max={99}
                value={form.priority}
                onChange={(e) => setForm((f) => ({ ...f, priority: Number(e.target.value) || 1 }))}
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-emerald-500"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
                Website URL
              </label>
              <input
                type="text"
                placeholder="https://www.michaelpage.co.in"
                value={form.website}
                onChange={(e) => setForm((f) => ({ ...f, website: e.target.value }))}
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
              />
            </div>
            <div className="space-y-1">
              <label className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
                Corporate Email Domains (comma-separated)
              </label>
              <input
                type="text"
                placeholder="michaelpage.co.in, michaelpage.com"
                value={form.domains}
                onChange={(e) => setForm((f) => ({ ...f, domains: e.target.value }))}
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
              />
            </div>
            <div className="space-y-1">
              <label className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
                Registration / Submit CV URL
              </label>
              <input
                type="text"
                placeholder="https://..."
                value={form.registerUrl}
                onChange={(e) => setForm((f) => ({ ...f, registerUrl: e.target.value }))}
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
              />
            </div>
            <div className="space-y-1">
              <label className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
                IT Jobs Listing URL
              </label>
              <input
                type="text"
                placeholder="https://..."
                value={form.jobsUrl}
                onChange={(e) => setForm((f) => ({ ...f, jobsUrl: e.target.value }))}
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
              />
            </div>
            <div className="space-y-1">
              <label className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
                General HR Email(s)
              </label>
              <input
                type="text"
                placeholder="resume@agency.com"
                value={form.generalEmails}
                onChange={(e) => setForm((f) => ({ ...f, generalEmails: e.target.value }))}
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
              />
            </div>
            <div className="space-y-1">
              <label className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
                WhatsApp / Phone
              </label>
              <input
                type="text"
                placeholder="+91 ..."
                value={form.whatsapp}
                onChange={(e) => setForm((f) => ({ ...f, whatsapp: e.target.value }))}
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
                Preferred Locations
              </label>
              <input
                type="text"
                value={form.locations}
                onChange={(e) => setForm((f) => ({ ...f, locations: e.target.value }))}
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-emerald-500"
              />
            </div>
            <div className="space-y-1">
              <label className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
                Target Roles
              </label>
              <input
                type="text"
                value={form.targetRoles}
                onChange={(e) => setForm((f) => ({ ...f, targetRoles: e.target.value }))}
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-emerald-500"
              />
            </div>
          </div>

          <div className="space-y-1">
            <label className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
              Notes / Strategy
            </label>
            <textarea
              rows={2}
              value={form.strategyNote}
              onChange={(e) => setForm((f) => ({ ...f, strategyNote: e.target.value }))}
              placeholder="Recruitment focus, consultant specialization, etc."
              className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-slate-700 hover:bg-slate-800 text-slate-300 text-xs font-semibold cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
            >
              {saving ? <Loader2 size={13} className="animate-spin" /> : <Plus size={13} />}
              Create Agency
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
