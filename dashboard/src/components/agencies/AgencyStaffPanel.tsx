"use client";

import { useMemo, useState } from "react";
import {
  CheckCircle2,
  ExternalLink,
  Loader2,
  Mail,
  MapPin,
  Phone,
  Plus,
  Search,
  Sparkles,
  Trash2,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import toast from "react-hot-toast";
import type { AgencyRecord, AgencyStaffContact } from "@/lib/agencies/constants";
import {
  useAddOrDiscoverAgencyStaffMutation,
  useUnlinkAgencyStaffMutation,
} from "@/lib/store/api/agenciesApi";

interface AgencyStaffPanelProps {
  agency: AgencyRecord;
  staff: AgencyStaffContact[];
  onRefresh: () => Promise<void> | void;
  onComposeTo: (contact: AgencyStaffContact) => void;
}

type StaffFilter = "all" | "with_email" | "linkedin" | "uncontacted" | "replied";

export default function AgencyStaffPanel({
  agency,
  staff,
  onRefresh,
  onComposeTo,
}: AgencyStaffPanelProps) {
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<StaffFilter>("all");
  const [showAddForm, setShowAddForm] = useState(false);
  const [allowPaidReveals, setAllowPaidReveals] = useState(false);

  const [addOrDiscoverStaff] =
    useAddOrDiscoverAgencyStaffMutation();
  const [unlinkStaff] = useUnlinkAgencyStaffMutation();
  const [discovering, setDiscovering] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [removingContactId, setRemovingContactId] = useState<string | null>(null);

  const [form, setForm] = useState({
    name: "",
    title: "IT Recruitment Consultant",
    email: "",
    linkedinUrl: "",
    location: "",
    phone: "",
    isGenericMailbox: false,
  });

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return staff.filter((c) => {
      if (filter === "with_email" && !c.email) return false;
      if (filter === "linkedin" && !c.linkedinUrl) return false;
      if (filter === "uncontacted" && c.contacted) return false;
      if (filter === "replied" && !c.replied) return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        c.title.toLowerCase().includes(q) ||
        c.email.toLowerCase().includes(q) ||
        c.location.toLowerCase().includes(q)
      );
    });
  }, [staff, search, filter]);

  const handleDiscover = async () => {
    setDiscovering(true);
    try {
      const data = await addOrDiscoverStaff({
        agencyId: agency._id,
        mode: "discover",
        allowPaid: allowPaidReveals,
        maxReveals: 3,
      }).unwrap();
      toast.success(
        `Synced ${data.discovered || 0} candidate contacts (${data.inserted || 0} new, ${data.updated || 0} updated).`
      );
      await onRefresh();
    } catch (err: unknown) {
      const msg =
        (err as { data?: { error?: string } })?.data?.error ||
        (err instanceof Error ? err.message : "Could not discover contacts");
      toast.error(msg);
    } finally {
      setDiscovering(false);
    }
  };

  const handleManualAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim() && !form.email.trim()) {
      toast.error("Provide a recruiter name or email address.");
      return;
    }
    setSubmitting(true);
    try {
      const data = await addOrDiscoverStaff({
        agencyId: agency._id,
        mode: "manual",
        ...form,
      }).unwrap();
      toast.success(data.mode === "updated" ? "Linked existing HR contact to agency." : "HR / staff contact added.");
      setForm({
        name: "",
        title: "IT Recruitment Consultant",
        email: "",
        linkedinUrl: "",
        location: "",
        phone: "",
        isGenericMailbox: false,
      });
      setShowAddForm(false);
      await onRefresh();
    } catch (err: unknown) {
      const msg =
        (err as { data?: { error?: string } })?.data?.error ||
        (err instanceof Error ? err.message : "Failed to save contact");
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  const handleRemove = async (contactId: string) => {
    setRemovingContactId(contactId);
    try {
      await unlinkStaff({ agencyId: agency._id, contactId }).unwrap();
      toast.success("Removed contact from this agency.");
      await onRefresh();
    } catch (err: unknown) {
      const msg =
        (err as { data?: { error?: string } })?.data?.error ||
        (err instanceof Error ? err.message : "Could not remove contact");
      toast.error(msg);
    } finally {
      setRemovingContactId((prev) => (prev === contactId ? null : prev));
    }
  };

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 bg-slate-950/60 border border-slate-800/80 rounded-2xl p-3.5">
        <div className="flex flex-wrap items-center gap-2 flex-1">
          <div className="relative flex-1 min-w-[200px]">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, role, email, city..."
              className="w-full bg-slate-900 border border-slate-800 rounded-xl pl-8 pr-3 py-1.5 text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:border-emerald-500/60"
            />
          </div>
          <div className="flex flex-wrap gap-1 bg-slate-900/90 p-1 rounded-xl border border-slate-800">
            {(
              [
                ["all", `All (${staff.length})`],
                ["with_email", "Has Email"],
                ["linkedin", "LinkedIn"],
                ["uncontacted", "Not Emailed"],
                ["replied", "Replied"],
              ] as [StaffFilter, string][]
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setFilter(key)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-medium transition-colors cursor-pointer ${
                  filter === key
                    ? "bg-emerald-500/15 text-emerald-300 border border-emerald-500/30"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label
            className="flex items-center gap-1.5 text-[11px] text-slate-400 bg-slate-900 border border-slate-800 px-2.5 py-1.5 rounded-xl cursor-pointer"
            title="Uses up to 3 paid Apollo email reveals during discovery (default off = CSV + free Apollo search + web LinkedIn + pattern verification)"
          >
            <input
              type="checkbox"
              checked={allowPaidReveals}
              onChange={(e) => setAllowPaidReveals(e.target.checked)}
              className="rounded border-slate-700 bg-slate-950 text-emerald-500 focus:ring-0"
            />
            Use Apollo reveals
          </label>
          <button
            type="button"
            onClick={handleDiscover}
            disabled={discovering}
            className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-60"
          >
            {discovering ? <Loader2 size={13} className="animate-spin" /> : <Sparkles size={13} className="text-amber-400" />}
            Populate via HR Finder
          </button>
          <button
            type="button"
            onClick={() => setShowAddForm((v) => !v)}
            className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            {showAddForm ? <X size={13} /> : <UserPlus size={13} />}
            {showAddForm ? "Close" : "Add HR / Staff"}
          </button>
        </div>
      </div>

      {/* Inline Manual Add Form */}
      {showAddForm && (
        <form
          onSubmit={handleManualAdd}
          className="bg-slate-950/80 border border-emerald-500/30 rounded-2xl p-4 space-y-3"
        >
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-bold text-emerald-300 uppercase tracking-wider flex items-center gap-1.5">
              <Plus size={13} /> Add Consultant or HR Contact to {agency.name}
            </h4>
            <a
              href={agency.linkedinSearchUrl}
              target="_blank"
              rel="noreferrer"
              className="text-[11px] text-sky-400 hover:text-sky-300 flex items-center gap-1"
            >
              Find on LinkedIn <ExternalLink size={11} />
            </a>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            <input
              type="text"
              placeholder="Full Name (e.g. Priya Singh)"
              value={form.name}
              onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
              className="bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
            />
            <input
              type="text"
              placeholder="Title (e.g. IT Recruitment Consultant)"
              value={form.title}
              onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
              className="bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
            />
            <input
              type="email"
              placeholder="Email (e.g. name@randstad.in)"
              value={form.email}
              onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
              className="bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
            />
            <input
              type="url"
              placeholder="LinkedIn URL (https://linkedin.com/in/...)"
              value={form.linkedinUrl}
              onChange={(e) => setForm((f) => ({ ...f, linkedinUrl: e.target.value }))}
              className="bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
            />
            <input
              type="text"
              placeholder="Location (e.g. Gurugram, India)"
              value={form.location}
              onChange={(e) => setForm((f) => ({ ...f, location: e.target.value }))}
              className="bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
            />
            <input
              type="text"
              placeholder="Phone / WhatsApp (optional)"
              value={form.phone}
              onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))}
              className="bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
            />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={form.isGenericMailbox}
                onChange={(e) => setForm((f) => ({ ...f, isGenericMailbox: e.target.checked }))}
                className="rounded border-slate-700 bg-slate-900 text-emerald-500"
              />
              Shared agency talent-pool mailbox (e.g. resume@...)
            </label>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
            >
              {submitting ? <Loader2 size={13} className="animate-spin" /> : <UserPlus size={13} />}
              Save to {agency.name}
            </button>
          </div>
        </form>
      )}

      {/* Staff List */}
      {filtered.length === 0 ? (
        <div className="bg-slate-950/50 border border-slate-800/80 rounded-2xl p-8 text-center space-y-3">
          <Users size={26} className="mx-auto text-slate-600" />
          <p className="text-sm font-medium text-slate-300">
            No HR or recruitment consultants listed for {agency.name} yet.
          </p>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            Click <span className="text-slate-200 font-semibold">Populate via HR Finder</span> to scan{" "}
            <code className="text-slate-300">Gurugram.csv</code>, Apollo, web/LinkedIn profiles & agency mailboxes, or add contacts manually.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {filtered.map((person) => (
            <div
              key={person.id}
              className="bg-slate-950/65 border border-slate-800/80 hover:border-slate-700 rounded-2xl p-4 flex flex-col justify-between gap-3 transition-colors"
            >
              <div className="space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h4 className="text-sm font-bold text-slate-100 truncate">{person.name}</h4>
                      {person.isGenericMailbox && (
                        <span className="px-1.5 py-0.5 rounded bg-amber-500/10 text-amber-300 border border-amber-500/20 text-[10px] font-mono">
                          General Inbox
                        </span>
                      )}
                      {person.replied && (
                        <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 text-[10px] font-semibold flex items-center gap-1">
                          <CheckCircle2 size={10} /> Replied
                        </span>
                      )}
                      {!person.replied && person.contacted && (
                        <span className="px-1.5 py-0.5 rounded bg-sky-500/10 text-sky-300 border border-sky-500/20 text-[10px] font-medium">
                          Emailed {person.lastContactedAt || ""}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-400 mt-0.5 line-clamp-1">
                      {person.title || "IT Recruitment Consultant"}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => handleRemove(person.id)}
                    disabled={removingContactId === person.id}
                    title="Unlink from agency"
                    className="p-1.5 text-slate-600 hover:text-rose-400 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {removingContactId === person.id ? (
                      <Loader2 size={13} className="animate-spin text-rose-400" />
                    ) : (
                      <Trash2 size={13} />
                    )}
                  </button>
                </div>

                <div className="space-y-1 text-xs">
                  <div className="flex items-center gap-2 text-slate-300">
                    <Mail size={12} className="text-slate-500 shrink-0" />
                    {person.email ? (
                      <span className="font-mono text-[11px] truncate">{person.email}</span>
                    ) : (
                      <span className="text-slate-500 italic">No email stored yet</span>
                    )}
                    {person.emailLabel && (
                      <span
                        className={`px-1.5 py-0.5 rounded text-[10px] font-mono border shrink-0 ${
                          person.emailLabel === "verified" || person.emailLabel === "user_added"
                            ? "bg-emerald-500/10 text-emerald-300 border-emerald-500/20"
                            : "bg-slate-800 text-slate-400 border-slate-700"
                        }`}
                      >
                        {person.emailLabel}
                      </span>
                    )}
                  </div>

                  {person.location && (
                    <div className="flex items-center gap-2 text-slate-400 text-[11px]">
                      <MapPin size={12} className="text-slate-500 shrink-0" />
                      <span className="truncate">{person.location}</span>
                    </div>
                  )}

                  {person.phone && (
                    <div className="flex items-center gap-2 text-slate-400 text-[11px]">
                      <Phone size={12} className="text-slate-500 shrink-0" />
                      <span>{person.phone}</span>
                    </div>
                  )}
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-800/70">
                <div className="flex items-center gap-2">
                  {person.linkedinUrl && (
                    <a
                      href={person.linkedinUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="px-2.5 py-1 rounded-lg bg-sky-500/10 hover:bg-sky-500/20 text-sky-300 border border-sky-500/20 text-[11px] font-medium flex items-center gap-1"
                    >
                      LinkedIn <ExternalLink size={11} />
                    </a>
                  )}
                  {person.threadCount > 0 && (
                    <span className="text-[11px] text-slate-400 font-mono">
                      {person.threadCount} thread{person.threadCount > 1 ? "s" : ""}
                    </span>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => onComposeTo(person)}
                  disabled={!person.email}
                  className="px-3 py-1.5 rounded-xl bg-emerald-600/90 hover:bg-emerald-500 disabled:bg-slate-800 disabled:text-slate-500 text-white text-[11px] font-semibold flex items-center gap-1.5 cursor-pointer transition-colors"
                >
                  <Mail size={12} />
                  {person.threadCount > 0 ? "Open Thread" : "AI Email"}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
