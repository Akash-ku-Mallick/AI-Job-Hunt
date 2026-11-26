"use client";

import { Terminal, Monitor, Columns2, MessageSquare, Activity, Gauge, Loader2 } from "lucide-react";
import toast from "react-hot-toast";
import ConfigCardHeader from "./ConfigCardHeader";
import { useAppDispatch, useAppSelector } from "@/lib/store/hooks";
import { setPipelineVisualizer } from "@/lib/store/slices/configSlice";
import { useGetUserConfigQuery, useUpdateUserConfigMutation } from "@/lib/store/api/configsApi";
import {
  DEFAULT_PIPELINE_VISUALIZER,
  type PipelineViewMode,
  type PipelineVisualizerConfig,
} from "@/types/configs";

const VIEW_MODES: {
  id: PipelineViewMode;
  label: string;
  description: string;
  icon: typeof Terminal;
}[] = [
  {
    id: "terminal",
    label: "Terminal Logs",
    description: "Classic monospace console output",
    icon: Terminal,
  },
  {
    id: "office_2d",
    label: "2D Worker Office",
    description: "Animated pixel-art workers across rooms",
    icon: Monitor,
  },
  {
    id: "split",
    label: "Split View",
    description: "2D office simulation + live log drawer",
    icon: Columns2,
  },
];

const SPEEDS: (0.5 | 1 | 2)[] = [0.5, 1, 2];

export default function PipelineVisualizerConfigurator() {
  const dispatch = useAppDispatch();
  const reduxVisualizer = useAppSelector(
    (state) => state.config.config.pipelineVisualizer
  );
  const { isLoading } = useGetUserConfigQuery();
  const [updateUserConfig, { isLoading: isSaving }] = useUpdateUserConfigMutation();

  const localCfg: PipelineVisualizerConfig = reduxVisualizer || DEFAULT_PIPELINE_VISUALIZER;

  const applyChange = async (patch: Partial<PipelineVisualizerConfig>, label: string) => {
    const next: PipelineVisualizerConfig = { ...localCfg, ...patch };
    dispatch(setPipelineVisualizer(next));
    try {
      await updateUserConfig({ pipelineVisualizer: next }).unwrap();
      toast.success(label);
    } catch {
      toast.error("Saved locally, failed to sync to database.");
    }
  };

  if (isLoading && !reduxVisualizer) {
    return (
      <div className="p-6 bg-slate-900/80 rounded-3xl border border-slate-800 text-slate-400 text-xs font-mono flex items-center gap-2">
        <Loader2 className="w-4 h-4 animate-spin text-sky-400" />
        <span>Loading Pipeline Visualizer Config...</span>
      </div>
    );
  }

  return (
    <div className="bg-slate-900/80 border border-slate-800/80 rounded-3xl p-6 shadow-xl space-y-5">
      <ConfigCardHeader
        icon={<Monitor size={20} />}
        iconClassName="bg-sky-500/10 border-sky-500/20 text-sky-400"
        title="Pipeline Execution Visualizer"
        badge={
          <span className="text-[10px] font-mono px-2 py-0.5 rounded-md bg-white/[0.04] text-slate-300 border border-white/[0.08]">
            {VIEW_MODES.find((m) => m.id === localCfg.viewMode)?.label || "Terminal Logs"}
          </span>
        }
        description="Choose how the Overview pipeline runner displays live scraping, 2-tier AI filtering, and auto-apply execution."
      >
        {isSaving && (
          <span className="inline-flex items-center gap-1 text-[11px] font-mono text-sky-400">
            <Loader2 className="w-3 h-3 animate-spin" />
            Syncing...
          </span>
        )}
      </ConfigCardHeader>

      {/* Mode Selector */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
        {VIEW_MODES.map((mode) => {
          const Icon = mode.icon;
          const active = localCfg.viewMode === mode.id;
          return (
            <button
              key={mode.id}
              type="button"
              onClick={() => applyChange({ viewMode: mode.id }, `Switched default view to ${mode.label}`)}
              className={`text-left p-3 rounded-xl border transition-all cursor-pointer ${
                active
                  ? "bg-sky-500/15 border-sky-400/50 text-white shadow-sm"
                  : "bg-black/25 border-white/[0.07] text-slate-400 hover:text-slate-200 hover:border-white/[0.15]"
              }`}
            >
              <div className="flex items-center gap-2">
                <Icon className={`w-4 h-4 ${active ? "text-sky-400" : "text-slate-400"}`} />
                <span className="text-xs font-semibold">{mode.label}</span>
              </div>
              <p className="text-[11px] text-slate-400 mt-1 leading-snug">{mode.description}</p>
            </button>
          );
        })}
      </div>

      {/* 2D Office Options */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
        <button
          type="button"
          onClick={() =>
            applyChange(
              { showSpeechBubbles: !localCfg.showSpeechBubbles },
              `Speech bubbles ${!localCfg.showSpeechBubbles ? "enabled" : "disabled"}`
            )
          }
          className="flex items-center justify-between gap-3 p-3 rounded-xl bg-black/25 border border-white/[0.07] hover:border-white/[0.15] transition-colors cursor-pointer"
        >
          <div className="flex items-center gap-2.5 text-left">
            <MessageSquare className="w-4 h-4 text-emerald-400 shrink-0" />
            <div>
              <p className="text-xs font-medium text-slate-200">Worker speech bubbles</p>
              <p className="text-[11px] text-slate-500">Show match scores & wait timers</p>
            </div>
          </div>
          <span
            className={`w-8 h-4 rounded-full relative transition-colors shrink-0 ${
              localCfg.showSpeechBubbles ? "bg-emerald-500" : "bg-slate-700"
            }`}
          >
            <span
              className={`w-3 h-3 bg-white rounded-full absolute top-0.5 transition-transform ${
                localCfg.showSpeechBubbles ? "translate-x-4" : "translate-x-0.5"
              }`}
            />
          </span>
        </button>

        <button
          type="button"
          onClick={() =>
            applyChange(
              { showLogTicker: !localCfg.showLogTicker },
              `Bottom log ticker ${!localCfg.showLogTicker ? "enabled" : "disabled"}`
            )
          }
          className="flex items-center justify-between gap-3 p-3 rounded-xl bg-black/25 border border-white/[0.07] hover:border-white/[0.15] transition-colors cursor-pointer"
        >
          <div className="flex items-center gap-2.5 text-left">
            <Activity className="w-4 h-4 text-amber-400 shrink-0" />
            <div>
              <p className="text-xs font-medium text-slate-200">Bottom log ticker</p>
              <p className="text-[11px] text-slate-500">1-line live log strip below office</p>
            </div>
          </div>
          <span
            className={`w-8 h-4 rounded-full relative transition-colors shrink-0 ${
              localCfg.showLogTicker ? "bg-emerald-500" : "bg-slate-700"
            }`}
          >
            <span
              className={`w-3 h-3 bg-white rounded-full absolute top-0.5 transition-transform ${
                localCfg.showLogTicker ? "translate-x-4" : "translate-x-0.5"
              }`}
            />
          </span>
        </button>
      </div>

      {/* Animation Speed */}
      <div className="flex items-center justify-between gap-3 p-3 rounded-xl bg-black/25 border border-white/[0.07]">
        <div className="flex items-center gap-2.5">
          <Gauge className="w-4 h-4 text-violet-400 shrink-0" />
          <div>
            <p className="text-xs font-medium text-slate-200">Worker movement speed</p>
            <p className="text-[11px] text-slate-500">Controls walking & badge animation pace</p>
          </div>
        </div>
        <div className="flex items-center gap-1 bg-slate-950/80 p-1 rounded-lg border border-white/[0.06]">
          {SPEEDS.map((spd) => (
            <button
              key={spd}
              type="button"
              onClick={() => applyChange({ animationSpeed: spd }, `Animation speed set to ${spd}x`)}
              className={`px-2.5 py-1 rounded-md text-[11px] font-mono transition-colors cursor-pointer ${
                localCfg.animationSpeed === spd
                  ? "bg-violet-500/20 text-violet-300 border border-violet-400/40 font-semibold"
                  : "text-slate-400 hover:text-slate-200 border border-transparent"
              }`}
            >
              {spd}x
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
