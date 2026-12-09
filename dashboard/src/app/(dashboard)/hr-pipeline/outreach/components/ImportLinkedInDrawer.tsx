"use client";

import { useCallback, useEffect, useState } from "react";
import { Building2, Clock, Flame, Loader2, MessageSquareText, Play, RotateCcw, Save, Search, ShieldCheck, X } from "lucide-react";
import toast from "react-hot-toast";
import {
  ProspectSource,
  ScheduleInterval,
  SourceType,
  useCreateProspectSourceMutation,
  useGetCampaignsQuery,
  useUpdateProspectSourceMutation,
} from "@/lib/store/api/campaignsApi";
import { DarkSelect } from "@/components/ui/DarkSelect";
import { getErrorMessage } from "./ui";

function clampInt(raw: string, min: number, max: number, fallback: number): number {
  const n = Number(raw);
  return Number.isFinite(n) && raw.trim() !== "" ? Math.min(max, Math.max(min, Math.round(n))) : fallback;
}

function getLinkedInUrlIssue(raw: string, sourceType: SourceType): string | null {
  if (sourceType === "hiring_companies") return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    const host = parsed.hostname.toLowerCase();
    if (host !== "linkedin.com" && !host.endsWith(".linkedin.com")) {
      return "Must be a linkedin.com URL.";
    }
    const p = parsed.pathname.toLowerCase();
    if (sourceType === "people_search" && (p.startsWith("/in/") || p.startsWith("/jobs/"))) {
      return "People search requires a /search/results/people/ URL, not a profile or job post.";
    }
    if (sourceType === "post_engagers" && (p.startsWith("/in/") || p.startsWith("/jobs/"))) {
      return "Post engagers requires a /posts/ or /feed/update/ URL, not a profile or job post.";
    }
    return null;
  } catch {
    return "Enter a valid https://www.linkedin.com/... URL.";
  }
}

const SOURCE_TYPES: { id: SourceType; label: string; hint: string; icon: typeof Search }[] = [
  {
    id: "people_search",
    label: "People search URL",
    hint: "Paginate a LinkedIn search URL (keywords, geoUrn, company) with daily caps",
    icon: Search,
  },
  {
    id: "post_engagers",
    label: "Post & engagers",
    hint: "Extract post author and commenters from a hiring post with excerpt context",
    icon: MessageSquareText,
  },
  {
    id: "hiring_companies",
    label: "Hiring companies",
    hint: "Auto-find HR contacts at companies currently active in your scraped jobs list",
    icon: Building2,
  },
];

const EXAMPLE_SEARCH_URL =
  "https://www.linkedin.com/search/results/people/?keywords=human%20resources&origin=FACETED_SEARCH&geoUrn=%5B%22105214831%22%5D";

export default function ImportLinkedInDrawer({
  onClose,
  onImported,
  defaultListName = "",
  initialSource = null,
}: {
  onClose: () => void;
  onImported?: (listName: string, startedRun: boolean) => void;
  defaultListName?: string;
  initialSource?: ProspectSource | null;
}) {
  const isEditing = Boolean(initialSource);
  const { data: campData } = useGetCampaignsQuery();
  const [createSource, { isLoading: isCreating }] = useCreateProspectSourceMutation();
  const [updateSource, { isLoading: isUpdating }] = useUpdateProspectSourceMutation();
  const isLoading = isCreating || isUpdating;

  const [sourceType, setSourceType] = useState<SourceType>(initialSource?.sourceType ?? "people_search");
  const [name, setName] = useState(initialSource?.name ?? defaultListName);
  const [url, setUrl] = useState(initialSource?.url ?? "");
  const [pagesInput, setPagesInput] = useState(String(initialSource?.maxPagesPerRun ?? 2));
  const [profilesInput, setProfilesInput] = useState(String(initialSource?.maxProfilesPerRun ?? 25));
  const [dailyCapInput, setDailyCapInput] = useState(String(initialSource?.dailyProfileCap ?? 40));
  const [verifyLimitInput, setVerifyLimitInput] = useState(
    String(initialSource?.verifyPerRunLimit ?? initialSource?.maxProfilesPerRun ?? 25)
  );
  const [verifyTouched, setVerifyTouched] = useState(Boolean(initialSource));
  const [autoEnrich, setAutoEnrich] = useState(initialSource?.autoEnrich ?? true);
  const [autoEnrollCampaignId, setAutoEnrollCampaignId] = useState(initialSource?.autoEnrollCampaignId ?? "");
  const [autoEnrollMinTemp, setAutoEnrollMinTemp] = useState<"hot" | "medium" | "cold">(
    initialSource?.autoEnrollMinTemp ?? "hot"
  );
  const [scheduleInterval, setScheduleInterval] = useState<ScheduleInterval>(
    initialSource?.scheduleInterval ?? "manual"
  );
  const [resetCursor, setResetCursor] = useState(false);

  const handleClose = useCallback(() => {
    if (!isLoading) onClose();
  }, [isLoading, onClose]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        handleClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [handleClose]);

  const campaigns = (campData?.campaigns || []).filter((c) => c.status !== "archived" && c.status !== "completed");
  const urlIssue = getLinkedInUrlIssue(url, sourceType);

  const submit = async (runNow: boolean) => {
    if (sourceType !== "hiring_companies" && !url.trim()) {
      toast.error("Paste a LinkedIn search or post URL first");
      return;
    }
    if (urlIssue) {
      toast.error(urlIssue);
      return;
    }

    const maxPagesPerRun = clampInt(pagesInput, 1, 10, 2);
    const maxProfilesPerRun = clampInt(profilesInput, 1, 60, 25);
    const dailyProfileCap = clampInt(dailyCapInput, 5, 150, 40);
    const verifyPerRunLimit = autoEnrich ? clampInt(verifyLimitInput, 0, 60, maxProfilesPerRun) : 0;

    try {
      if (isEditing && initialSource) {
        const res = await updateSource({
          id: initialSource._id,
          name: name.trim() || initialSource.name,
          sourceType,
          url: sourceType === "hiring_companies" ? "" : url.trim(),
          maxPagesPerRun,
          maxProfilesPerRun,
          dailyProfileCap,
          autoEnrich,
          verifyPerRunLimit,
          autoEnrollCampaignId: autoEnrollCampaignId || null,
          autoEnrollMinTemp,
          scheduleInterval,
          resetCursor: resetCursor || undefined,
        }).unwrap();
        toast.success("SmartList source updated");
        onImported?.(res.source.name, false);
        onClose();
        return;
      }

      const res = await createSource({
        name: name.trim() || undefined,
        sourceType,
        url: sourceType === "hiring_companies" ? "" : url.trim(),
        maxPagesPerRun,
        maxProfilesPerRun,
        dailyProfileCap,
        autoEnrich,
        verifyPerRunLimit,
        autoEnrollCampaignId: autoEnrollCampaignId || null,
        autoEnrollMinTemp,
        scheduleInterval,
        runNow,
      }).unwrap();

      const startedRun = Boolean(res.runResult && (res.runResult as { started?: boolean; alreadyRunning?: boolean }).started);
      toast.success(
        runNow
          ? "SmartList saved and scraper launched in background"
          : "SmartList source saved"
      );

      onImported?.(res.source.name, startedRun);
      onClose();
    } catch (err) {
      toast.error(getErrorMessage(err, isEditing ? "Failed to update LinkedIn source" : "Failed to save LinkedIn source"));
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-150"
      onClick={handleClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="import-linkedin-title"
    >
      <div
        className="w-full max-w-lg max-h-[90vh] bg-[#141720] border border-white/[0.08] rounded-2xl p-5 sm:p-6 shadow-2xl flex flex-col gap-4 animate-in zoom-in-95 duration-150"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start gap-3.5">
          <div className="w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0 border bg-blue-500/10 border-blue-500/20">
            <Search className="w-5 h-5 text-blue-400" />
          </div>

          <div className="flex-1 min-w-0 pr-2">
            <h2 id="import-linkedin-title" className="text-base font-semibold text-slate-100 tracking-tight">
              {isEditing ? "Edit LinkedIn intent source" : "Import LinkedIn intent source"}
            </h2>
            <p className="text-xs text-slate-400 mt-0.5 leading-relaxed">
              {isEditing
                ? "Update search URL, rate-limit caps, SMTP verification budget, and recurring schedule."
                : "Build a SmartList from LinkedIn searches, hiring posts, or active job companies."}
            </p>
          </div>

          <button
            type="button"
            onClick={handleClose}
            disabled={isLoading}
            aria-label="Close modal"
            className="p-1.5 -mr-1 -mt-1 text-slate-400 hover:text-slate-200 rounded-lg hover:bg-white/[0.05] transition-colors disabled:opacity-50 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 min-h-0 overflow-y-auto space-y-4 pr-1">
          {/* Signal Type Picker */}
          <div className="space-y-2">
            <span className="block text-[11px] font-medium text-slate-300">Signal source type</span>
            <div className="grid grid-cols-1 gap-2">
              {SOURCE_TYPES.map((t) => {
                const Icon = t.icon;
                const active = sourceType === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setSourceType(t.id)}
                    className={`text-left p-3 rounded-xl border transition-colors cursor-pointer flex items-start gap-3 ${
                      active
                        ? "bg-blue-500/[0.08] border-blue-500/40 text-slate-100"
                        : "bg-[#0d0f15] border-white/[0.06] text-slate-300 hover:border-white/[0.12] hover:text-slate-100"
                    }`}
                  >
                    <div
                      className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 border ${
                        active
                          ? "bg-blue-500/10 border-blue-500/20 text-blue-400"
                          : "bg-white/[0.04] border-white/[0.08] text-slate-400"
                      }`}
                    >
                      <Icon size={15} />
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-slate-100">{t.label}</div>
                      <div className="text-[11px] text-slate-400 mt-0.5 leading-relaxed">{t.hint}</div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* SmartList Name */}
          <div>
            <label className="block text-[11px] font-medium text-slate-300 mb-1.5">
              SmartList name
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={
                sourceType === "hiring_companies"
                  ? "Hiring Companies HR Signal"
                  : sourceType === "post_engagers"
                    ? "Hiring Post Engagers"
                    : "India HR Search (Bengaluru)"
              }
              className="w-full h-9 px-3 rounded-lg bg-[#0d0f15] border border-white/[0.08] focus:border-blue-500/60 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none transition-colors"
            />
          </div>

          {/* LinkedIn URL */}
          {sourceType !== "hiring_companies" && (
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-[11px] font-medium text-slate-300">
                  {sourceType === "post_engagers" ? "LinkedIn post or feed URL" : "LinkedIn people search URL"}
                </label>
                {sourceType === "people_search" && !url && (
                  <button
                    type="button"
                    onClick={() => setUrl(EXAMPLE_SEARCH_URL)}
                    className="text-[11px] text-blue-400 hover:text-blue-300 hover:underline cursor-pointer"
                  >
                    Use HR geoUrn sample
                  </button>
                )}
              </div>
              <textarea
                rows={2}
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder={
                  sourceType === "post_engagers"
                    ? "https://www.linkedin.com/posts/..."
                    : EXAMPLE_SEARCH_URL
                }
                className={`w-full px-3 py-2 rounded-lg bg-[#0d0f15] border text-xs font-mono text-slate-200 placeholder:text-slate-500 focus:outline-none transition-colors ${
                  urlIssue ? "border-rose-500/60 focus:border-rose-500" : "border-white/[0.08] focus:border-blue-500/60"
                }`}
              />
              {urlIssue && (
                <p className="mt-1 text-[11px] text-rose-400">{urlIssue}</p>
              )}
              {isEditing && sourceType === "people_search" && (
                <div className="mt-1.5 flex items-center justify-between text-[11px] text-slate-400">
                  <span>Next run resumes from Page {initialSource?.nextPageCursor ?? 1}</span>
                  {(initialSource?.nextPageCursor ?? 1) > 1 && (
                    <label className="inline-flex items-center gap-1.5 text-slate-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={resetCursor}
                        onChange={(e) => setResetCursor(e.target.checked)}
                        className="accent-blue-500"
                      />
                      <RotateCcw size={11} />
                      <span>Reset cursor to Page 1</span>
                    </label>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Safety Guardrails & Schedule */}
          <div className="p-3.5 rounded-xl bg-[#0d0f15] border border-white/[0.06] space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-medium text-slate-100">
                <ShieldCheck size={14} className="text-emerald-400" />
                <span>LinkedIn rate-limit guardrails</span>
              </div>
              <span className="inline-flex items-center gap-1 text-[11px] text-slate-400">
                <Clock size={11} />
                <span>Schedule</span>
              </span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Pages / run</label>
                <input
                  type="number"
                  min={1}
                  max={10}
                  value={pagesInput}
                  onChange={(e) => setPagesInput(e.target.value)}
                  onBlur={() => setPagesInput(String(clampInt(pagesInput, 1, 10, 2)))}
                  className="w-full h-8 px-2.5 rounded-lg bg-[#141720] border border-white/[0.08] focus:border-blue-500/60 text-xs font-mono tabular-nums text-slate-100 focus:outline-none transition-colors"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Max profiles</label>
                <input
                  type="number"
                  min={1}
                  max={60}
                  value={profilesInput}
                  onChange={(e) => {
                    const v = e.target.value;
                    setProfilesInput(v);
                    if (!verifyTouched && autoEnrich) setVerifyLimitInput(v);
                  }}
                  onBlur={() => {
                    const clamped = String(clampInt(profilesInput, 1, 60, 25));
                    setProfilesInput(clamped);
                    if (!verifyTouched && autoEnrich) setVerifyLimitInput(clamped);
                  }}
                  className="w-full h-8 px-2.5 rounded-lg bg-[#141720] border border-white/[0.08] focus:border-blue-500/60 text-xs font-mono tabular-nums text-slate-100 focus:outline-none transition-colors"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">24h daily cap</label>
                <input
                  type="number"
                  min={5}
                  max={150}
                  value={dailyCapInput}
                  onChange={(e) => setDailyCapInput(e.target.value)}
                  onBlur={() => setDailyCapInput(String(clampInt(dailyCapInput, 5, 150, 40)))}
                  className="w-full h-8 px-2.5 rounded-lg bg-[#141720] border border-white/[0.08] focus:border-blue-500/60 text-xs font-mono tabular-nums text-slate-100 focus:outline-none transition-colors"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">SMTP checks</label>
                <input
                  type="number"
                  min={0}
                  max={60}
                  disabled={!autoEnrich}
                  value={autoEnrich ? verifyLimitInput : "0"}
                  onChange={(e) => {
                    setVerifyTouched(true);
                    setVerifyLimitInput(e.target.value);
                  }}
                  onBlur={() => setVerifyLimitInput(String(clampInt(verifyLimitInput, 0, 60, 25)))}
                  className="w-full h-8 px-2.5 rounded-lg bg-[#141720] border border-white/[0.08] focus:border-blue-500/60 text-xs font-mono tabular-nums text-slate-100 disabled:opacity-40 focus:outline-none transition-colors"
                />
              </div>
            </div>
            <div>
              <label className="block text-[11px] text-slate-400 mb-1">Auto-refresh cadence (worker scheduler)</label>
              <DarkSelect
                instanceId="import-schedule-interval"
                accentColor="blue"
                value={scheduleInterval}
                onChange={(val) => setScheduleInterval((val as ScheduleInterval) || "manual")}
                options={[
                  { value: "manual", label: "Manual trigger only" },
                  { value: "daily", label: "Daily auto-run (every 24h)" },
                  { value: "weekly", label: "Weekly auto-run (every 7d)" },
                ]}
              />
            </div>
          </div>

          {/* Post-scrape Waterfall & Auto-Enroll */}
          <div className="p-3.5 rounded-xl bg-[#0d0f15] border border-white/[0.06] space-y-3">
            <label className="flex items-start gap-2.5 text-xs text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={autoEnrich}
                onChange={(e) => setAutoEnrich(e.target.checked)}
                className="mt-0.5 accent-blue-500"
              />
              <span>
                <span className="font-medium text-slate-100 block">Email waterfall and AI hooks</span>
                <span className="text-[11px] text-slate-400 leading-relaxed">
                  Resolve company domains, verify emails via hr_finder, score Hot/Medium/Cold fit, and write opening hooks.
                </span>
              </span>
            </label>

            <div className="pt-2.5 border-t border-white/[0.06] space-y-2.5">
              <div className="flex items-center gap-1.5 text-xs font-medium text-slate-100">
                <Flame size={13} className="text-amber-400" />
                <span>SmartList auto-enroll (optional)</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <DarkSelect
                  instanceId="import-auto-enroll-campaign"
                  accentColor="blue"
                  value={autoEnrollCampaignId}
                  onChange={(val) => setAutoEnrollCampaignId(String(val ?? ""))}
                  options={[
                    { value: "", label: "Review manually first" },
                    ...campaigns.map((c) => ({
                      value: c._id,
                      label: `Auto-enroll: ${c.name}`,
                    })),
                  ]}
                />
                <DarkSelect
                  instanceId="import-auto-enroll-min-temp"
                  accentColor="blue"
                  value={autoEnrollMinTemp}
                  onChange={(val) => setAutoEnrollMinTemp((val as "hot" | "medium" | "cold") || "hot")}
                  isDisabled={!autoEnrollCampaignId}
                  className={!autoEnrollCampaignId ? "opacity-45" : ""}
                  options={[
                    { value: "hot", label: "Hot intent leads only" },
                    { value: "medium", label: "Hot + Medium leads" },
                    { value: "cold", label: "All matched leads" },
                  ]}
                />
              </div>
              {autoEnrollCampaignId && (
                <p className="text-[11px] text-slate-400">
                  Only leads with a verified deliverable email auto-enroll; others stay in Prospects for manual review.
                </p>
              )}
            </div>
          </div>
        </div>

        {/* Footer Buttons */}
        <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-white/[0.06]">
          <button
            type="button"
            onClick={handleClose}
            disabled={isLoading}
            className="px-3.5 py-2 rounded-lg text-xs font-medium text-slate-300 hover:text-slate-100 bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] transition-colors disabled:opacity-50 cursor-pointer"
          >
            Cancel
          </button>
          {isEditing ? (
            <button
              type="button"
              onClick={() => void submit(false)}
              disabled={isLoading || Boolean(urlIssue)}
              className="px-4 py-2 rounded-lg text-xs font-medium bg-blue-600 hover:bg-blue-500 text-white shadow-md shadow-blue-950/40 inline-flex items-center gap-1.5 transition-all active:scale-95 disabled:opacity-50 cursor-pointer"
            >
              {isLoading ? <Loader2 size={13} className="animate-spin" /> : <Save size={13} />}
              <span>{isLoading ? "Saving..." : "Save changes"}</span>
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={() => void submit(false)}
                disabled={isLoading || Boolean(urlIssue)}
                className="px-3.5 py-2 rounded-lg text-xs font-medium text-slate-200 hover:text-white bg-white/[0.06] hover:bg-white/[0.1] border border-white/[0.08] inline-flex items-center gap-1.5 transition-colors disabled:opacity-50 cursor-pointer"
              >
                <Save size={13} />
                <span>Save SmartList</span>
              </button>
              <button
                type="button"
                onClick={() => void submit(true)}
                disabled={isLoading || Boolean(urlIssue)}
                className="px-4 py-2 rounded-lg text-xs font-medium bg-blue-600 hover:bg-blue-500 text-white shadow-md shadow-blue-950/40 inline-flex items-center gap-1.5 transition-all active:scale-95 disabled:opacity-50 cursor-pointer"
              >
                {isLoading ? <Loader2 size={13} className="animate-spin" /> : <Play size={13} />}
                <span>{isLoading ? "Starting..." : "Save & run now"}</span>
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
