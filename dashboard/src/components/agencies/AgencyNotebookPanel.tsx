"use client";

import { useState } from "react";
import {
  Bookmark,
  CheckCircle2,
  Loader2,
  NotebookPen,
  Pin,
  Plus,
  Trash2,
} from "lucide-react";
import toast from "react-hot-toast";
import type { AgencyNote, AgencyRecord } from "@/lib/agencies/constants";
import {
  useAddAgencyNoteMutation,
  useDeleteAgencyNoteMutation,
  useUpdateAgencyNoteMutation,
} from "@/lib/store/api/agenciesApi";

interface AgencyNotebookPanelProps {
  agency: AgencyRecord;
  notes: AgencyNote[];
  onRefresh: () => Promise<void> | void;
}

const KIND_STYLES: Record<AgencyNote["kind"], string> = {
  note: "bg-slate-800 text-slate-300 border-slate-700",
  milestone: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30",
  call: "bg-sky-500/15 text-sky-300 border-sky-500/30",
  portal: "bg-amber-500/15 text-amber-300 border-amber-500/30",
};

const QUICK_MILESTONES: { kind: AgencyNote["kind"]; title: string; content: string }[] = [
  {
    kind: "portal",
    title: "Candidate Profile Registered",
    content: "Completed candidate profile registration on agency portal.",
  },
  {
    kind: "portal",
    title: "CV Submitted to Database",
    content: "Uploaded latest Full Stack Developer (2.8 yrs MERN + AI/RAG) CV.",
  },
  {
    kind: "milestone",
    title: "LinkedIn Recruiters Connected",
    content: "Sent LinkedIn connection notes to IT Recruitment Consultants.",
  },
  {
    kind: "call",
    title: "Recruiter Screening Call",
    content: "Discussed ₹11–12 LPA expectation & Chandigarh / Gurugram / Noida / Remote availability.",
  },
];

export default function AgencyNotebookPanel({
  agency,
  notes,
  onRefresh,
}: AgencyNotebookPanelProps) {
  const [kind, setKind] = useState<AgencyNote["kind"]>("note");
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [addAgencyNote, { isLoading: saving }] = useAddAgencyNoteMutation();
  const [updateAgencyNote] = useUpdateAgencyNoteMutation();
  const [deleteAgencyNote] = useDeleteAgencyNoteMutation();
  const [savingMilestone, setSavingMilestone] = useState<string | null>(null);
  const [pinningNoteId, setPinningNoteId] = useState<string | null>(null);
  const [deletingNoteId, setDeletingNoteId] = useState<string | null>(null);

  const addEntry = async (
    payload: {
      kind: AgencyNote["kind"];
      title: string;
      content: string;
      pinned?: boolean;
    },
    milestoneKey?: string
  ) => {
    if (milestoneKey) setSavingMilestone(milestoneKey);
    try {
      await addAgencyNote({ agencyId: agency._id, ...payload }).unwrap();
      toast.success("Added to progress notebook.");
      await onRefresh();
    } catch (err: unknown) {
      const msg =
        (err as { data?: { error?: string } })?.data?.error ||
        (err instanceof Error ? err.message : "Could not save note");
      toast.error(msg);
    } finally {
      if (milestoneKey) setSavingMilestone((prev) => (prev === milestoneKey ? null : prev));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() && !content.trim()) {
      toast.error("Write a note title or update first.");
      return;
    }
    await addEntry({ kind, title: title.trim(), content: content.trim() });
    setTitle("");
    setContent("");
  };

  const togglePin = async (note: AgencyNote) => {
    setPinningNoteId(note._id);
    try {
      await updateAgencyNote({
        agencyId: agency._id,
        noteId: note._id,
        pinned: !note.pinned,
      }).unwrap();
      await onRefresh();
    } catch (err: unknown) {
      const msg =
        (err as { data?: { error?: string } })?.data?.error ||
        (err instanceof Error ? err.message : "Could not pin note");
      toast.error(msg);
    } finally {
      setPinningNoteId((prev) => (prev === note._id ? null : prev));
    }
  };

  const handleDelete = async (noteId: string) => {
    setDeletingNoteId(noteId);
    try {
      await deleteAgencyNote({ agencyId: agency._id, noteId }).unwrap();
      toast.success("Notebook entry removed.");
      await onRefresh();
    } catch (err: unknown) {
      const msg =
        (err as { data?: { error?: string } })?.data?.error ||
        (err instanceof Error ? err.message : "Could not delete note");
      toast.error(msg);
    } finally {
      setDeletingNoteId((prev) => (prev === noteId ? null : prev));
    }
  };

  return (
    <div className="space-y-4">
      {/* Quick Milestones */}
      <div className="bg-slate-950/60 border border-slate-800/80 rounded-2xl p-4 space-y-2.5">
        <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
          <CheckCircle2 size={13} className="text-emerald-400" />
          Quick Progress Milestones
        </span>
        <div className="flex flex-wrap gap-2">
          {QUICK_MILESTONES.map((m) => (
            <button
              key={m.title}
              type="button"
              disabled={saving}
              onClick={() => addEntry(m, m.title)}
              className="px-2.5 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 hover:border-emerald-500/30 text-xs text-slate-200 flex items-center gap-1.5 cursor-pointer transition-colors disabled:opacity-60 disabled:cursor-not-allowed"
            >
              {saving && savingMilestone === m.title ? (
                <Loader2 size={12} className="animate-spin text-emerald-400" />
              ) : (
                <Plus size={12} className="text-emerald-400" />
              )}
              {m.title}
            </button>
          ))}
        </div>
      </div>

      {/* Add Note Form */}
      <form
        onSubmit={handleSubmit}
        className="bg-slate-950/70 border border-slate-800/80 rounded-2xl p-4 space-y-3"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-bold text-slate-200 flex items-center gap-1.5">
            <NotebookPen size={14} className="text-indigo-400" />
            Log Progress Note for {agency.name}
          </span>
          <div className="flex gap-1 bg-slate-900 p-1 rounded-xl border border-slate-800">
            {(["note", "milestone", "call", "portal"] as AgencyNote["kind"][]).map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => setKind(k)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-medium capitalize cursor-pointer ${
                  kind === k ? KIND_STYLES[k] + " border" : "text-slate-400 hover:text-slate-200"
                }`}
              >
                {k}
              </button>
            ))}
          </div>
        </div>

        <input
          type="text"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Summary title (e.g. Spoke with Priya regarding Gurugram MERN role)"
          className="w-full bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
        />
        <textarea
          rows={3}
          value={content}
          onChange={(e) => setContent(e.target.value)}
          placeholder="Track calls, client shortlists, compensation discussions, follow-up dates..."
          className="w-full bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
        />
        <div className="flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
          >
            {saving ? <Loader2 size={13} className="animate-spin" /> : <Plus size={13} />}
            Save Note
          </button>
        </div>
      </form>

      {/* Timeline */}
      {notes.length === 0 ? (
        <div className="bg-slate-950/40 border border-slate-800/80 rounded-2xl p-8 text-center space-y-2">
          <Bookmark size={24} className="mx-auto text-slate-600" />
          <p className="text-sm text-slate-300 font-medium">No notebook entries yet.</p>
          <p className="text-xs text-slate-500">
            Log portal signups, CV uploads, recruiter calls, and follow-up dates here.
          </p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {notes.map((n) => (
            <div
              key={n._id}
              className={`rounded-2xl p-4 border transition-colors ${
                n.pinned
                  ? "bg-amber-950/15 border-amber-500/30"
                  : "bg-slate-950/60 border-slate-800/80"
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="space-y-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span
                      className={`px-2 py-0.5 rounded-md text-[10px] font-mono uppercase border ${KIND_STYLES[n.kind]}`}
                    >
                      {n.kind}
                    </span>
                    <h4 className="text-sm font-semibold text-slate-100">{n.title}</h4>
                    <span className="text-[11px] text-slate-500 font-mono">
                      {new Date(n.createdAt).toLocaleString()}
                    </span>
                  </div>
                  {n.content && (
                    <p className="text-xs text-slate-300 whitespace-pre-wrap leading-relaxed">
                      {n.content}
                    </p>
                  )}
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => togglePin(n)}
                    disabled={pinningNoteId === n._id || deletingNoteId === n._id}
                    title={n.pinned ? "Unpin note" : "Pin note"}
                    className={`p-1.5 rounded-lg transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                      n.pinned
                        ? "text-amber-300 bg-amber-500/15"
                        : "text-slate-500 hover:text-slate-200"
                    }`}
                  >
                    {pinningNoteId === n._id ? (
                      <Loader2 size={13} className="animate-spin" />
                    ) : (
                      <Pin size={13} />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(n._id)}
                    disabled={deletingNoteId === n._id || pinningNoteId === n._id}
                    title="Delete entry"
                    className="p-1.5 rounded-lg text-slate-500 hover:text-rose-400 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {deletingNoteId === n._id ? (
                      <Loader2 size={13} className="animate-spin text-rose-400" />
                    ) : (
                      <Trash2 size={13} />
                    )}
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
