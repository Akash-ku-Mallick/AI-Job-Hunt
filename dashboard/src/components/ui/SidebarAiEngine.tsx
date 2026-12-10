"use client";

import { memo, useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  ChevronRight,
  Cpu,
  Loader2,
  Plus,
  RotateCcw,
  Save,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import toast from "react-hot-toast";
import { getApiErrorMessage } from "@/lib/apiError";
import { PROVIDER_LABELS, formatAiModelOption, isFreeAiModel } from "@/lib/aiModels";
import {
  useGetAiPreferencesQuery,
  useUpdateAiPreferencesMutation,
} from "@/lib/store/api/systemApi";
import { useAiModelCatalog } from "./AiModelSelect";
import { useConfirm } from "./ConfirmModalProvider";
import DarkSelect from "./DarkSelect";

const OPEN_AI_QUEUE_EVENT = "open-ai-queue-modal";

export function openSidebarAiQueueModal() {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(OPEN_AI_QUEUE_EVENT));
  }
}

function formatTokens(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}k`;
  return String(n);
}

function formatUsd(n: number): string {
  if (n === 0) return "$0.00";
  if (n < 0.01) return `$${n.toFixed(4)}`;
  return `$${n.toFixed(2)}`;
}

/** Compact pill placed in /configs & /jd-automation/config showing the single global AI engine queue. */
export const GlobalAiEngineBadge = memo(function GlobalAiEngineBadge() {
  const { byId } = useAiModelCatalog();
  const { data: prefs } = useGetAiPreferencesQuery();
  const queue = prefs?.aiModelQueue || ["openai/gpt-oss-120b"];
  const primaryId = queue[0] || "openai/gpt-oss-120b";
  const primary = byId.get(primaryId);
  const fallbacks = Math.max(0, queue.length - 1);

  return (
    <button
      type="button"
      onClick={openSidebarAiQueueModal}
      className="w-full text-left flex items-center justify-between gap-3 px-3 py-2 rounded-xl bg-[#0d1018] hover:bg-[#141824] border border-white/[0.08] transition-colors cursor-pointer group"
    >
      <div className="flex items-center gap-2.5 min-w-0">
        <span className="w-7 h-7 rounded-lg bg-blue-500/10 border border-blue-500/20 text-blue-400 flex items-center justify-center shrink-0">
          <Cpu size={14} />
        </span>
        <div className="min-w-0">
          <div className="text-xs font-medium text-[#eef0f5] truncate">
            {primary ? `${primary.name} (${PROVIDER_LABELS[primary.provider]})` : primaryId}
            {fallbacks > 0 && (
              <span className="ml-1.5 text-[11px] font-mono text-[#7a8296]">
                +{fallbacks} fallback{fallbacks === 1 ? "" : "s"}
              </span>
            )}
          </div>
          <div className="text-[11px] text-[#7a8296]">
            Global AI queue configured once in sidebar
          </div>
        </div>
      </div>
      <span className="shrink-0 text-[11px] font-medium text-blue-400 group-hover:underline">
        Change
      </span>
    </button>
  );
});

/** Sidebar AI Engine & Credits card trigger. */
export const SidebarAiEngineCard = memo(function SidebarAiEngineCard({
  collapsed = false,
  onNavigate,
}: {
  collapsed?: boolean;
  onNavigate?: () => void;
}) {
  const { byId } = useAiModelCatalog();
  const { data: prefs } = useGetAiPreferencesQuery();

  const savedQueue =
    prefs?.aiModelQueue && prefs.aiModelQueue.length > 0 ? prefs.aiModelQueue : ["openai/gpt-oss-120b"];
  const primaryId = savedQueue[0] || "openai/gpt-oss-120b";
  const primaryModel = byId.get(primaryId);
  const fallbackCount = Math.max(0, savedQueue.length - 1);
  const primaryName = primaryModel ? primaryModel.name : primaryId;
  const providerLabel = primaryModel ? PROVIDER_LABELS[primaryModel.provider] : null;
  const primaryFree = primaryModel ? isFreeAiModel(primaryModel) : false;

  const queueMeta = providerLabel
    ? fallbackCount > 0
      ? `${providerLabel} +${fallbackCount}`
      : providerLabel
    : fallbackCount > 0
      ? `1+${fallbackCount}`
      : "1 active";

  const orCredits = prefs?.openrouterCredits;
  const usage = prefs?.usage;
  const telemetryLeft =
    orCredits && orCredits.remaining !== null
      ? `${formatUsd(orCredits.remaining)} left`
      : usage
        ? `${formatUsd(usage.monthCostUsd)} · 30d`
        : "Configure queue";

  const telemetryRight = primaryFree
    ? "Free"
    : usage
      ? `${formatTokens(usage.monthTokens)} tok`
      : null;

  const handleClick = () => {
    onNavigate?.();
    openSidebarAiQueueModal();
  };

  if (collapsed) {
    return (
      <div className="flex justify-center">
        <button
          type="button"
          onClick={handleClick}
          aria-label={`AI engine: ${primaryName} (${telemetryLeft})`}
          className="group/item relative w-8 h-8 rounded-lg bg-[#11141c] hover:bg-[#1a1e28] border border-white/[0.08] text-[#a3a9b8] hover:text-[#eef0f5] flex items-center justify-center transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-white/25"
        >
          <Cpu size={16} strokeWidth={1.5} />
          <span
            role="tooltip"
            className="pointer-events-none fixed left-[68px] px-3 py-2 rounded-lg bg-[#11141c] border border-white/[0.08] text-[12px] leading-4 font-medium text-[#eef0f5] shadow-md opacity-0 -translate-x-1 group-hover/item:opacity-100 group-hover/item:translate-x-0 transition-[opacity,transform] duration-150 whitespace-nowrap z-50 text-left"
          >
            <span className="block">{primaryName}</span>
            <span className="font-mono tabular-nums font-normal text-[#7a8296] block mt-0.5">
              {queueMeta} · {telemetryLeft}
            </span>
          </span>
        </button>
      </div>
    );
  }

  return (
    <button
      type="button"
      onClick={handleClick}
      aria-label={`Configure AI engine queue: ${primaryName}, ${telemetryLeft}`}
      className="w-full text-left p-3 rounded-lg bg-[#11141c] hover:bg-[#1a1e28] border border-white/[0.08] transition-colors duration-150 cursor-pointer group focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-white/25"
    >
      <div className="flex items-center justify-between gap-2 text-[12px] leading-4 text-[#7a8296]">
        <span className="inline-flex items-center gap-2 min-w-0">
          <Cpu
            size={16}
            strokeWidth={1.5}
            className="text-[#7a8296] group-hover:text-[#a3a9b8] transition-colors duration-150 shrink-0"
          />
          <span className="truncate">AI engine</span>
        </span>
        <span className="font-mono tabular-nums truncate shrink-0">
          {queueMeta}
        </span>
      </div>

      <div className="mt-2 flex items-center justify-between gap-2">
        <span className="text-[14px] leading-5 font-medium text-[#eef0f5] truncate">
          {primaryName}
        </span>
        <ChevronRight
          size={16}
          strokeWidth={1.5}
          className="text-[#7a8296] opacity-60 group-hover:opacity-100 group-hover:text-[#eef0f5] transition-[opacity,color] duration-150 shrink-0"
          aria-hidden="true"
        />
      </div>

      <div className="mt-2 pt-2 border-t border-white/[0.06] flex items-center justify-between gap-2 text-[12px] leading-4 font-mono tabular-nums">
        <span className="inline-flex items-center gap-2 min-w-0 text-[#a3a9b8]">
          <span
            className="w-1.5 h-1.5 rounded-full bg-[#4cc38a] shrink-0"
            aria-hidden="true"
          />
          <span className="truncate">{telemetryLeft}</span>
        </span>
        {telemetryRight && (
          <span
            className={`shrink-0 ${
              primaryFree ? "text-[#4cc38a]" : "text-[#7a8296]"
            }`}
          >
            {telemetryRight}
          </span>
        )}
      </div>
    </button>
  );
});

/** Lightweight modal host mounted in Navigation; hooks and catalog subscriptions only activate when opened. */
export function SidebarAiEngineModal() {
  const [open, setOpen] = useState(false);

  const handleOpen = useCallback(() => setOpen(true), []);
  const handleClose = useCallback(() => setOpen(false), []);

  useEffect(() => {
    window.addEventListener(OPEN_AI_QUEUE_EVENT, handleOpen);
    return () => window.removeEventListener(OPEN_AI_QUEUE_EVENT, handleOpen);
  }, [handleOpen]);

  if (!open) return null;
  return <SidebarAiEngineModalContent onClose={handleClose} />;
}

/** Active Fallback Queue & Credits modal content. */
function SidebarAiEngineModalContent({ onClose }: { onClose: () => void }) {
  const { models, byId } = useAiModelCatalog();
  const { data: prefs } = useGetAiPreferencesQuery();
  const [updatePrefs, { isLoading: saving }] = useUpdateAiPreferencesMutation();
  const confirm = useConfirm();

  const savedQueue = useMemo(
    () => (prefs?.aiModelQueue && prefs.aiModelQueue.length > 0 ? prefs.aiModelQueue : ["openai/gpt-oss-120b"]),
    [prefs]
  );

  const [draftQueue, setDraftQueue] = useState<string[]>(savedQueue);
  const [modelToAdd, setModelToAdd] = useState("");
  const [confirming, setConfirming] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !saving && !confirming && !e.defaultPrevented) {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [saving, confirming, onClose]);

  const orCredits = prefs?.openrouterCredits;
  const usage = prefs?.usage;

  const addableOptions = useMemo(
    () => models.filter((m) => !draftQueue.includes(m.id)).map(formatAiModelOption),
    [models, draftQueue]
  );

  const moveItem = (index: number, delta: -1 | 1) => {
    const nextIdx = index + delta;
    if (nextIdx < 0 || nextIdx >= draftQueue.length) return;
    const copy = [...draftQueue];
    [copy[index], copy[nextIdx]] = [copy[nextIdx], copy[index]];
    setDraftQueue(copy);
  };

  const removeItem = (index: number) => {
    if (draftQueue.length <= 1) {
      toast.error("Keep at least 1 model in the queue");
      return;
    }
    setDraftQueue((prev) => prev.filter((_, i) => i !== index));
  };

  const addItem = () => {
    if (!modelToAdd || draftQueue.includes(modelToAdd)) return;
    if (draftQueue.length >= 10) {
      toast.error("Queue supports up to 10 fallback models");
      return;
    }
    setDraftQueue((prev) => [...prev, modelToAdd]);
    setModelToAdd("");
  };

  const handleReset = () => {
    setDraftQueue([
      "openai/gpt-oss-120b",
      "openai/gpt-4o-mini",
      "meta-llama/llama-3.3-70b-instruct",
      "llama3.2",
    ]);
  };

  const handleSave = () => {
    if (draftQueue.length === 0 || saving || confirming) return;
    const primaryInfo = byId.get(draftQueue[0]);
    const primaryLabel = primaryInfo?.name || draftQueue[0];

    setConfirming(true);
    confirm({
      title: "Save global AI engine queue?",
      entityName: primaryLabel,
      description: `All job matching, scraping, and outreach automation will follow this ${draftQueue.length}-model priority order starting with ${primaryLabel}.`,
      confirmText: "Save queue",
      cancelText: "Cancel",
      variant: "info",
    })
      .then((ok) => {
        setConfirming(false);
        if (!ok) return;
        return updatePrefs({ aiModelQueue: draftQueue })
          .unwrap()
          .then(() => {
            toast.success("Global AI engine queue updated");
            onClose();
          })
          .catch((err: unknown) => {
            toast.error(getApiErrorMessage(err, "Failed to save AI queue"));
          });
      })
      .catch(() => {
        setConfirming(false);
      });
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
      onClick={() => !saving && !confirming && onClose()}
      role="dialog"
      aria-modal="true"
      aria-labelledby="ai-queue-modal-title"
    >
      <div
        className="w-full max-w-xl max-h-[90vh] bg-[#141720] border border-white/[0.08] rounded-2xl p-5 sm:p-6 shadow-2xl flex flex-col gap-4"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start gap-3.5">
          <div className="w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0 border bg-blue-500/10 border-blue-500/20">
            <Sparkles className="w-5 h-5 text-blue-400" />
          </div>
          <div className="flex-1 min-w-0 pr-2">
            <h2 id="ai-queue-modal-title" className="text-base font-semibold text-slate-100 tracking-tight">
              Global AI Engine Queue &amp; Credits
            </h2>
            <p className="text-xs text-slate-400 mt-0.5 leading-relaxed">
              Choose your Primary model and Fallback queue once. All scrapers, matchers, and outreach writers follow this exact order.
            </p>
          </div>
          <button
            type="button"
            onClick={() => !saving && !confirming && onClose()}
            aria-label="Close modal"
            className="p-1.5 -mr-1 -mt-1 text-slate-400 hover:text-slate-200 rounded-lg hover:bg-white/[0.05] transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 min-h-0 flex flex-col gap-4">
          {/* Credits & Usage Stats */}
          <div className="shrink-0 grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <div className="p-3 rounded-xl bg-[#0d0f15] border border-white/[0.06]">
              <div className="text-[11px] text-slate-400">OpenRouter credits</div>
              {orCredits && orCredits.remaining !== null ? (
                <>
                  <div className="text-sm font-semibold font-mono tabular-nums text-emerald-300 mt-0.5">
                    {formatUsd(orCredits.remaining)} left
                  </div>
                  <div className="text-[10px] font-mono text-slate-500 mt-0.5">
                    Used {formatUsd(orCredits.totalUsage ?? 0)} / {formatUsd(orCredits.totalCredits ?? 0)}
                  </div>
                </>
              ) : (
                <div className="text-xs text-slate-400 mt-1">
                  {prefs?.providers.openrouter
                    ? orCredits?.error || "Balance unavailable"
                    : "Key not configured"}
                </div>
              )}
            </div>

            <div className="p-3 rounded-xl bg-[#0d0f15] border border-white/[0.06]">
              <div className="text-[11px] text-slate-400">Today spend &amp; volume</div>
              <div className="text-sm font-semibold font-mono tabular-nums text-slate-100 mt-0.5">
                {formatUsd(usage?.todayCostUsd ?? 0)}
              </div>
              <div className="text-[10px] font-mono text-slate-500 mt-0.5">
                {usage?.todayRequests ?? 0} req · {formatTokens(usage?.todayTokens ?? 0)} tokens
              </div>
            </div>

            <div className="p-3 rounded-xl bg-[#0d0f15] border border-white/[0.06]">
              <div className="text-[11px] text-slate-400">30-day spend &amp; volume</div>
              <div className="text-sm font-semibold font-mono tabular-nums text-blue-300 mt-0.5">
                {formatUsd(usage?.monthCostUsd ?? 0)}
              </div>
              <div className="text-[10px] font-mono text-slate-500 mt-0.5">
                {usage?.monthRequests ?? 0} req · {formatTokens(usage?.monthTokens ?? 0)} tokens
              </div>
            </div>
          </div>

          {/* Ordered Fallback Queue */}
          <div className="flex-1 min-h-0 flex flex-col gap-2">
            <div className="shrink-0 flex items-center justify-between">
              <span className="text-[11px] font-medium text-slate-300">
                Execution &amp; fallback order ({draftQueue.length}/10)
              </span>
              <button
                type="button"
                onClick={handleReset}
                className="inline-flex items-center gap-1 text-[11px] text-slate-400 hover:text-slate-200 cursor-pointer"
              >
                <RotateCcw size={11} />
                <span>Reset default queue</span>
              </button>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain space-y-2 pr-1">
              {draftQueue.map((modelId, idx) => {
                const info = byId.get(modelId);
                const prov = info?.provider || "openrouter";
                const providerReady = prefs?.providers ? prefs.providers[prov] : true;

                return (
                  <div
                    key={modelId}
                    className={`p-3 rounded-xl border flex items-center justify-between gap-3 ${
                      idx === 0
                        ? "bg-blue-500/[0.07] border-blue-500/35"
                        : "bg-[#0d0f15] border-white/[0.06]"
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-mono font-medium border ${
                            idx === 0
                              ? "bg-blue-500/15 text-blue-300 border-blue-500/30"
                              : "bg-white/[0.04] text-slate-400 border-white/[0.08]"
                          }`}
                        >
                          {idx === 0 ? "PRIMARY" : `FALLBACK #${idx}`}
                        </span>
                        <span className="text-xs font-medium text-slate-100 truncate">
                          {info?.name || modelId}
                        </span>
                        <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-white/[0.04] text-slate-300">
                          {PROVIDER_LABELS[prov] || prov}
                        </span>
                        {isFreeAiModel(info) && (
                          <span className="text-[10px] font-mono font-semibold px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                            FREE · $0
                          </span>
                        )}
                        {!providerReady && (
                          <span className="text-[10px] text-amber-300">
                            (API key missing — auto-skips)
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-400 font-mono mt-1 flex items-center gap-2 flex-wrap">
                        <span>{modelId}</span>
                        {info?.pricing && <span>· {info.pricing}</span>}
                        {info?.contextWindow && <span>· {Math.round(info.contextWindow / 1000)}k ctx</span>}
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => moveItem(idx, -1)}
                        disabled={idx === 0}
                        aria-label="Move up"
                        className="p-1.5 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] text-slate-300 disabled:opacity-30 cursor-pointer"
                      >
                        <ArrowUp size={12} />
                      </button>
                      <button
                        type="button"
                        onClick={() => moveItem(idx, 1)}
                        disabled={idx === draftQueue.length - 1}
                        aria-label="Move down"
                        className="p-1.5 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] text-slate-300 disabled:opacity-30 cursor-pointer"
                      >
                        <ArrowDown size={12} />
                      </button>
                      <button
                        type="button"
                        onClick={() => removeItem(idx)}
                        disabled={draftQueue.length <= 1}
                        aria-label="Remove from queue"
                        className="p-1.5 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 disabled:opacity-30 cursor-pointer"
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Add Model Control */}
          {addableOptions.length > 0 && (
            <div className="shrink-0 p-3 rounded-xl bg-[#0d0f15] border border-white/[0.06] space-y-2">
              <label className="block text-[11px] font-medium text-slate-300">
                Add model to fallback queue
              </label>
              <div className="flex items-center gap-2">
                <div className="flex-1 min-w-0">
                  <DarkSelect
                    instanceId="sidebar-add-ai-model"
                    accentColor="blue"
                    isSearchable
                    placeholder="Search Groq, OpenRouter, or Ollama model..."
                    options={addableOptions}
                    value={modelToAdd}
                    onChange={(val) => setModelToAdd(String(val ?? ""))}
                  />
                </div>
                <button
                  type="button"
                  onClick={addItem}
                  disabled={!modelToAdd}
                  className="h-9 px-3 rounded-lg bg-white/[0.06] hover:bg-white/[0.1] border border-white/[0.08] text-xs font-medium text-slate-100 inline-flex items-center gap-1.5 disabled:opacity-40 cursor-pointer shrink-0"
                >
                  <Plus size={13} />
                  <span>Add</span>
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-white/[0.06]">
          <button
            type="button"
            onClick={() => !saving && !confirming && onClose()}
            disabled={saving || confirming}
            className="px-3.5 py-2 rounded-lg text-xs font-medium text-slate-300 hover:text-slate-100 bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] transition-colors disabled:opacity-50 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={saving || confirming || draftQueue.length === 0}
            className="px-4 py-2 rounded-lg text-xs font-medium bg-blue-600 hover:bg-blue-500 text-white shadow-md shadow-blue-950/40 inline-flex items-center gap-1.5 transition-colors duration-150 disabled:opacity-50 cursor-pointer"
          >
            {saving ? <Loader2 size={13} className="animate-spin" /> : <Save size={13} />}
            <span>{saving ? "Saving..." : "Save queue"}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
