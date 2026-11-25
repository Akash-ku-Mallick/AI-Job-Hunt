"use client";

import React, { useState, useEffect } from "react";
import { 
  Send, 
  Copy, 
  ExternalLink, 
  Sparkles, 
  Loader2, 
  CheckCircle2, 
  User, 
  FileText,
  AlertCircle
} from "lucide-react";

const LinkedinIcon = ({ className = "w-4 h-4" }: { className?: string }) => (
  <svg className={className} fill="currentColor" viewBox="0 0 24 24">
    <path d="M19 3a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h14m-.5 15.5v-5.3a3.26 3.26 0 0 0-3.26-3.26c-.85 0-1.84.52-2.28 1.3v-1.11h-2.79v8.37h2.79v-4.93c0-.77.62-1.4 1.39-1.4a1.4 1.4 0 0 1 1.4 1.4v4.93h2.75M6.88 8.56a1.68 1.68 0 0 0 1.68-1.68c0-.93-.75-1.69-1.68-1.69a1.69 1.69 0 0 0-1.69 1.69c0 .93.76 1.68 1.69 1.68m1.39 9.94v-8.37H5.5v8.37h2.77z" />
  </svg>
);
import { toast } from "react-hot-toast";
import { ParseResponse, HRContact } from "../types";
import { useRecordJdOutreachMutation, useRefineEmailPromptMutation, useWriteOutreachMessageMutation } from "@/lib/store/api/jdAutomationApi";
import { useGetProfileQuery } from "@/lib/store/api/profileApi";

interface JdLinkedinOutreachTabProps {
  result: ParseResponse;
  selectedContact: HRContact | null;
  onJobStatusUpdate?: (newStatus: string) => void;
}

export default function JdLinkedinOutreachTab({
  result,
  selectedContact,
  onJobStatusUpdate,
}: JdLinkedinOutreachTabProps) {
  const job = result.job;
  const defaultUrl = selectedContact?.linkedinUrl || "";
  const [linkedinUrl, setLinkedinUrl] = useState(defaultUrl);
  const [mode, setMode] = useState<"note" | "inmail">("note");
  
  // Plain starting text (saved-template mode). "Write with AI" replaces it with an AI-written message.
  const { data: profile } = useGetProfileQuery();
  const candidateName = profile?.name || "";
  const defaultNotePitch = result.linkedinDraft || 
    `Hi ${selectedContact?.firstName || "there"}, I applied for the ${job?.Title || "role"} role at ${job?.Company || "your company"} and would like to connect.${candidateName ? ` - ${candidateName}` : ""}`;

  const defaultInmailPitch = `Hi ${selectedContact?.firstName || "there"},\n\nI applied for the ${job?.Title || "role"} role at ${job?.Company || "your company"} and my background lines up with the requirements.\n\nI would be glad to share details or a few project examples.\n\nBest,\n${candidateName}`;

  const [pitchText, setPitchText] = useState(mode === "note" ? defaultNotePitch : defaultInmailPitch);
  const [refinePrompt, setRefinePrompt] = useState("");
  const [refining, setRefining] = useState(false);

  const [writeMessage, { isLoading: writing }] = useWriteOutreachMessageMutation();
  const [writtenOnce, setWrittenOnce] = useState(false);
  const [recordOutreach, { isLoading: loggingOutreach }] = useRecordJdOutreachMutation();
  const [refinePromptApi] = useRefineEmailPromptMutation();

  // Update pitch when mode switches or result updates from background enrichment
  useEffect(() => {
    if (mode === "note") {
      setPitchText(result.linkedinDraft || defaultNotePitch);
    } else {
      setPitchText(defaultInmailPitch);
    }
  }, [mode, result.linkedinDraft]);

  // Update recipient when selectedContact changes
  useEffect(() => {
    if (selectedContact?.linkedinUrl) {
      setLinkedinUrl(selectedContact.linkedinUrl);
    }
  }, [selectedContact]);

  const maxNoteChars = 300;
  const isOverCharLimit = mode === "note" && pitchText.length > maxNoteChars;

  const [refinementStatus, setRefinementStatus] = useState<string>("");

  const handleRefinePitch = async () => {
    if (!refinePrompt.trim()) {
      toast.error("Please enter refinement instructions.");
      return;
    }
    if (!pitchText.trim()) {
      toast.error("There is no pitch text to refine.");
      return;
    }

    setRefining(true);
    setRefinementStatus("Initiating pitch refinement...");

    try {
      const res = await fetch("/api/jd-automation/prompt", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          context: pitchText,
          prompt: refinePrompt.trim(),
          channel: "linkedin",
          mode: mode,
          maxChars: mode === "note" ? 300 : 1200,
        }),
      });

      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.error || `Server returned ${res.statusText}`);
      }

      if (!res.body) throw new Error("No response stream received from AI.");

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let accumulated = "";
      let hasStartedRefining = false;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() || "";

        for (const line of lines) {
          if (!line.trim()) continue;
          try {
            const parsed = JSON.parse(line);
            if (parsed.status === "connecting" || parsed.status === "generating") {
              setRefinementStatus(parsed.message);
            } else if (parsed.status === "chunk") {
              accumulated += parsed.text;
              if (!hasStartedRefining) {
                hasStartedRefining = true;
                setPitchText(parsed.text);
                setRefinementStatus("Streaming refined pitch...");
              } else {
                setPitchText(accumulated);
              }
            } else if (parsed.status === "done") {
              setRefinementStatus(parsed.message);
              setPitchText((current) => {
                let cleaned = current.trim();
                if (cleaned.startsWith("```")) {
                  const firstNL = cleaned.indexOf("\n");
                  cleaned = firstNL !== -1 ? cleaned.substring(firstNL + 1) : cleaned.replace(/^```[a-zA-Z]*/, "");
                }
                if (cleaned.endsWith("```")) {
                  cleaned = cleaned.substring(0, cleaned.length - 3);
                }
                return cleaned.trim();
              });
              toast.success("LinkedIn pitch refined successfully!");
            } else if (parsed.status === "error") {
              throw new Error(parsed.message);
            }
          } catch (e: any) {
            if (e.message && line.includes('"status":"error"')) throw e;
          }
        }
      }
      setRefinePrompt("");
    } catch (err: any) {
      setRefinementStatus(`Failed: ${err.message}`);
      toast.error(err.message || "An error occurred during refinement.");
    } finally {
      setRefining(false);
    }
  };

  const handleWriteWithAI = async () => {
    try {
      const res = await writeMessage({
        kind: mode === "note" ? "linkedin_note" : "inmail",
        title: job?.Title || "",
        company: job?.Company || "",
        description: job?.Description || "",
        research: result.companyDetail || job?.companyDetail || "",
        recruiter: selectedContact
          ? { name: `${selectedContact.firstName || ""} ${selectedContact.lastName || ""}`.trim(), title: selectedContact.job_title || "" }
          : null,
        currentDraft: pitchText,
      }).unwrap();
      setPitchText(res.body);
      setWrittenOnce(true);
      if (res.source === "template") {
        toast("AI could not produce a clean draft, used the saved template.", { icon: "ℹ️" });
      } else {
        toast.success("New draft written.");
      }
    } catch (err) {
      toast.error((err as { data?: { error?: string } })?.data?.error || "Failed to write the message.");
    }
  };

  const handleCopyPitch = () => {
    if (!pitchText) return;
    navigator.clipboard.writeText(pitchText);
    toast.success("LinkedIn pitch copied to clipboard!");
  };

  const handleOpenLinkedIn = () => {
    const target = linkedinUrl.trim() || "https://www.linkedin.com/messaging/";
    const formattedUrl = target.startsWith("http") ? target : `https://${target}`;
    window.open(formattedUrl, "_blank");
  };

  const handleLogLinkedInOutreach = async () => {
    if (!job?.ReferenceURL) {
      toast.error("Missing job reference URL.");
      return;
    }

    if (isOverCharLimit) {
      toast.error("LinkedIn Connection Note exceeds the 300 character limit.");
      return;
    }

    try {
      const res = await recordOutreach({
        referenceUrl: job.ReferenceURL,
        channel: "linkedin",
        to: linkedinUrl || selectedContact?.linkedinEmail || "LinkedIn Outreach",
        subject: `LinkedIn Pitch (${mode === "note" ? "Connection Note" : "InMail"})`,
        body: pitchText,
      }).unwrap();

      if (res.success) {
        toast.success("LinkedIn outreach logged! Status updated to 'Outreach Sent'.");
        if (onJobStatusUpdate) {
          onJobStatusUpdate("Outreach Sent");
        }
      }
    } catch (err: any) {
      toast.error(err?.data?.error || "Failed to log LinkedIn outreach.");
    }
  };

  return (
    <div className="space-y-4">
      {/* Target Recipient Info Bar */}
      <div className="bg-black/20 p-3 rounded-lg border border-white/[0.06] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-7 h-7 rounded-md bg-white/[0.04] border border-white/[0.08] text-slate-300 flex items-center justify-center shrink-0">
            <User size={14} />
          </div>
          <div>
            <p className="text-xs font-medium text-white">
              {selectedContact?.firstName
                ? `${selectedContact.firstName} ${selectedContact.lastName || ""}`
                : "LinkedIn recruiting contact"}
            </p>
            <p className="text-[10px] text-slate-400 truncate">
              {selectedContact?.job_title || "Target company team member"}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <input
            type="text"
            value={linkedinUrl}
            onChange={(e) => setLinkedinUrl(e.target.value)}
            placeholder="https://linkedin.com/in/profile"
            className="bg-black/40 border border-white/[0.08] text-xs text-blue-300 font-mono rounded-lg px-2.5 py-1.5 focus:outline-none focus:border-white/20 w-56 truncate"
          />
          {linkedinUrl && (
            <button
              type="button"
              onClick={handleOpenLinkedIn}
              className="p-1.5 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] text-slate-300 hover:text-white transition-colors"
              title="Open profile in LinkedIn"
            >
              <ExternalLink size={13} />
            </button>
          )}
        </div>
      </div>

      {/* Mode Switcher: Connection Note (300 limit) vs InMail / Direct Message */}
      <div className="flex items-center justify-between border-b border-white/[0.06] pb-2.5">
        <div className="flex gap-1.5">
          <button
            type="button"
            onClick={() => setMode("note")}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
              mode === "note"
                ? "bg-white/[0.08] text-white border border-white/[0.1]"
                : "text-slate-400 hover:text-slate-200 border border-transparent"
            }`}
          >
            Connection note (300 chars)
          </button>
          <button
            type="button"
            onClick={() => setMode("inmail")}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
              mode === "inmail"
                ? "bg-white/[0.08] text-white border border-white/[0.1]"
                : "text-slate-400 hover:text-slate-200 border border-transparent"
            }`}
          >
            InMail / direct message
          </button>
        </div>

        {/* Character Count Badge */}
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={handleWriteWithAI}
            disabled={writing}
            className="bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white font-medium px-3 py-1.5 rounded-lg text-xs flex items-center gap-1.5 transition-colors"
          >
            {writing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : null}
            <span>{writtenOnce ? "New variant" : "Write with AI"}</span>
          </button>
          <span
            className={`text-xs font-mono ${
              isOverCharLimit ? "text-rose-400 font-medium" : "text-slate-500"
            }`}
          >
            {pitchText.length} {mode === "note" && `/ ${maxNoteChars}`}
          </span>
          {isOverCharLimit && <AlertCircle size={13} className="text-rose-400 shrink-0" />}
        </div>
      </div>

      {/* Pitch Body Editor */}
      <div className="space-y-1">
        <label className="text-xs font-medium text-slate-300">
          LinkedIn pitch message
        </label>
        <textarea
          rows={mode === "note" ? 5 : 8}
          value={pitchText}
          onChange={(e) => setPitchText(e.target.value)}
          placeholder="Type or paste your LinkedIn connection note or message..."
          className={`w-full bg-black/30 border rounded-lg p-3 text-xs text-white placeholder-slate-500 outline-none transition-colors font-sans leading-relaxed ${
            isOverCharLimit
              ? "border-rose-500/80 focus:border-rose-500"
              : "border-white/[0.08] hover:border-white/[0.14] focus:border-white/20"
          }`}
        />
        {isOverCharLimit && (
          <p className="text-xs text-rose-400 font-mono">
            Connection notes must be under 300 characters for standard LinkedIn connection requests.
          </p>
        )}
      </div>

      {/* AI Refiner Widget */}
      <div className="bg-black/20 border border-white/[0.06] rounded-lg p-3 space-y-2">
        <div className="flex items-center gap-1.5 text-xs font-medium text-slate-300">
          <span>Refine pitch</span>
        </div>
        <div className="flex gap-2">
          <input
            type="text"
            value={refinePrompt}
            onChange={(e) => setRefinePrompt(e.target.value)}
            placeholder="e.g. 'make it punchier', 'keep under 250 characters'"
            disabled={refining}
            className="flex-1 bg-black/40 border border-white/[0.08] focus:border-white/20 rounded-lg px-3 py-1.5 text-xs text-white placeholder-slate-500 outline-none transition-colors disabled:opacity-50"
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                handleRefinePitch();
              }
            }}
          />
          <button
            type="button"
            onClick={handleRefinePitch}
            disabled={refining || !refinePrompt.trim()}
            className="bg-white/[0.06] hover:bg-white/[0.1] disabled:bg-white/[0.02] text-slate-200 border border-white/[0.08] font-medium px-3.5 py-1.5 rounded-lg text-xs flex items-center gap-1.5 transition-colors disabled:opacity-40"
          >
            {refining ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : null}
            <span>Refine</span>
          </button>
        </div>

        {refinementStatus && (
          <div className="flex items-center gap-2 text-[11px] font-mono text-slate-400 bg-black/30 p-2 rounded border border-white/[0.04]">
            {refining ? (
              <Loader2 className="w-3 h-3 text-blue-400 animate-spin" />
            ) : (
              <CheckCircle2 className="w-3 h-3 text-emerald-400" />
            )}
            <span>{refinementStatus}</span>
          </div>
        )}
      </div>

      {/* Action Buttons Bar */}
      <div className="flex flex-col sm:flex-row items-center justify-between gap-2.5 pt-1">
        <div className="flex items-center gap-2 w-full sm:w-auto">
          <button
            type="button"
            onClick={handleCopyPitch}
            className="w-full sm:w-auto bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] text-slate-300 px-3.5 py-2 rounded-lg text-xs font-medium flex items-center justify-center gap-1.5 transition-colors"
          >
            <Copy size={13} className="text-slate-400" />
            <span>Copy pitch</span>
          </button>

          <button
            type="button"
            onClick={handleOpenLinkedIn}
            className="w-full sm:w-auto bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] text-slate-300 hover:text-white px-3.5 py-2 rounded-lg text-xs font-medium flex items-center justify-center gap-1.5 transition-colors"
          >
            <ExternalLink size={13} />
            <span>Open LinkedIn</span>
          </button>
        </div>

        <button
          type="button"
          onClick={handleLogLinkedInOutreach}
          disabled={loggingOutreach || isOverCharLimit || !pitchText.trim()}
          className="w-full sm:w-auto bg-blue-600 hover:bg-blue-500 text-white font-medium px-4 py-2 rounded-lg flex items-center justify-center gap-2 transition-colors text-xs disabled:opacity-50"
        >
          {loggingOutreach ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send size={13} />}
          <span>Log LinkedIn outreach</span>
        </button>
      </div>
    </div>
  );
}
