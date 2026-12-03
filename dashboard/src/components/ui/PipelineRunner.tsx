"use client";

import { useState, useEffect, useRef, useMemo } from "react";
import {
  Terminal,
  Play,
  RotateCcw,
  AlertTriangle,
  CheckCircle,
  Pause,
  Sliders,
  Layers,
  Sparkles,
  Info,
  ExternalLink,
  Zap,
  AlertCircle,
  Copy,
  Check,
  Monitor,
  Columns2
} from "lucide-react";
import toast from "react-hot-toast";
import AuthRequiredBanner from "@/components/ui/AuthRequiredBanner";
import OfficePipelineVisualizer from "@/components/ui/OfficePipelineVisualizer";
import {
  useGetPipelineStatusQuery,
  useStartPipelineMutation,
  usePausePipelineMutation,
  useResumePipelineMutation,
} from "@/lib/store/api/pipelineApi";
import { useGetEmailConfigQuery } from "@/lib/store/api/emailConfigApi";
import {
  useGetUserConfigQuery,
  useUpdateUserConfigMutation,
  useGetAvailableProvidersQuery,
} from "@/lib/store/api/configsApi";
import { useAppDispatch, useAppSelector } from "@/lib/store/hooks";
import { toggleSource, setAutoApply as setAutoApplyAction, setPipelineVisualizer } from "@/lib/store/slices/configSlice";
import { ProviderMeta, DEFAULT_PIPELINE_VISUALIZER, type PipelineViewMode } from "@/types/configs";
import LinkedInConfigurator from "@/components/ui/LinkedInConfigurator";
import IndeedConfigurator from "@/components/ui/IndeedConfigurator";
import HiristConfigurator from "@/components/ui/HiristConfigurator";
import NaukriConfigurator from "@/components/ui/NaukriConfigurator";
import WellfoundConfigurator from "@/components/ui/WellfoundConfigurator";
import GreenhouseConfigurator from "@/components/ui/GreenhouseConfigurator";

type ActiveTab = "console" | "linkedin" | "indeed" | "hirist" | "naukri" | "wellfound" | "greenhouse" | string;

const PROVIDER_STYLES: Record<string, { activeText: string; activeBg: string; activeBorder: string; dot: string; checkboxText: string }> = {
  linkedin: {
    activeText: "text-slate-200",
    activeBg: "bg-white/[0.08]",
    activeBorder: "border-white/[0.14]",
    dot: "bg-sky-400",
    checkboxText: "text-blue-500 focus:ring-0",
  },
  indeed: {
    activeText: "text-slate-200",
    activeBg: "bg-white/[0.08]",
    activeBorder: "border-white/[0.14]",
    dot: "bg-blue-400",
    checkboxText: "text-blue-500 focus:ring-0",
  },
  hirist: {
    activeText: "text-slate-200",
    activeBg: "bg-white/[0.08]",
    activeBorder: "border-white/[0.14]",
    dot: "bg-teal-400",
    checkboxText: "text-blue-500 focus:ring-0",
  },
  naukri: {
    activeText: "text-slate-200",
    activeBg: "bg-white/[0.08]",
    activeBorder: "border-white/[0.14]",
    dot: "bg-amber-400",
    checkboxText: "text-blue-500 focus:ring-0",
  },
  wellfound: {
    activeText: "text-slate-200",
    activeBg: "bg-white/[0.08]",
    activeBorder: "border-white/[0.14]",
    dot: "bg-rose-400",
    checkboxText: "text-blue-500 focus:ring-0",
  },
  greenhouse: {
    activeText: "text-slate-200",
    activeBg: "bg-white/[0.08]",
    activeBorder: "border-white/[0.14]",
    dot: "bg-emerald-400",
    checkboxText: "text-emerald-500 focus:ring-0",
  },
};

const DEFAULT_PROVIDER_LIST: ProviderMeta[] = [
  { id: "linkedin", name: "LinkedIn", description: "LinkedIn Jobs", isEnabled: true, isSelected: true },
  { id: "indeed", name: "Indeed", description: "Indeed Jobs", isEnabled: false, isSelected: false },
  { id: "hirist", name: "Hirist", description: "Hirist.tech Jobs", isEnabled: true, isSelected: true },
  { id: "naukri", name: "Naukri", description: "Naukri.com Jobs", isEnabled: true, isSelected: true },
  { id: "wellfound", name: "Wellfound", description: "Wellfound (AngelList) Startup Jobs", isEnabled: false, isSelected: false },
  { id: "greenhouse", name: "MyGreenhouse", description: "MyGreenhouse ATS Job Search", isEnabled: false, isSelected: false },
];

export default function PipelineRunner() {
  const dispatch = useAppDispatch();
  const reduxConfig = useAppSelector((state) => state.config.config);

  const [activeTab, setActiveTab] = useState<ActiveTab>("console");
  const { data: pipelineData, refetch: refetchStatus } = useGetPipelineStatusQuery();
  const { data: emailConfigData } = useGetEmailConfigQuery();
  const { data: providersResponse } = useGetAvailableProvidersQuery();
  const { data: userConfigData } = useGetUserConfigQuery();
  const [updateUserConfig] = useUpdateUserConfigMutation();

  const [startPipeline, { isLoading: isStarting }] = useStartPipelineMutation();
  const [pausePipeline, { isLoading: isPausing }] = usePausePipelineMutation();
  const [resumePipeline, { isLoading: isResuming }] = useResumePipelineMutation();

  const status = pipelineData?.status || "Idle";
  const logs = Array.isArray(pipelineData?.logs)
    ? pipelineData.logs.join("\n")
    : typeof pipelineData?.logs === "string"
      ? pipelineData.logs
      : "";

  const isEmailConfigured = !!emailConfigData?.email && !!emailConfigData?.password;
  const isLoading = isStarting || isPausing || isResuming;

  // Compute enabled providers list dynamically from API or Redux providers config
  const enabledProviders = useMemo<ProviderMeta[]>(() => {
    if (providersResponse?.enabledProviders && providersResponse.enabledProviders.length > 0) {
      return providersResponse.enabledProviders;
    }
    const providers = reduxConfig?.providers;
    if (providers) {
      return Object.entries(providers)
        .filter(([_, p]) => p && (p.isEnabled === undefined || p.isEnabled === true))
        .map(([id, p]) => {
          const meta = DEFAULT_PROVIDER_LIST.find((dp) => dp.id === id);
          return {
            id,
            name: meta?.name || id.charAt(0).toUpperCase() + id.slice(1),
            description: meta?.description || "",
            badgeColor: meta?.badgeColor,
            isEnabled: true,
            isSelected: Boolean(reduxConfig.selectedSources?.[id]),
          };
        });
    }
    return DEFAULT_PROVIDER_LIST.filter((p) => p.isEnabled);
  }, [providersResponse, reduxConfig]);

  // Read selected sources, autoApply, and visualizer config directly from Redux / DB
  const selectedSources = reduxConfig.selectedSources || {};
  const autoApply = Boolean(reduxConfig.autoApply);
  const visualizerConfig = reduxConfig.pipelineVisualizer || DEFAULT_PIPELINE_VISUALIZER;
  const viewMode: PipelineViewMode = visualizerConfig.viewMode || "terminal";

  const handleQuickViewModeChange = async (nextMode: PipelineViewMode) => {
    if (nextMode === viewMode) return;
    const nextVisualizer = { ...visualizerConfig, viewMode: nextMode };
    dispatch(setPipelineVisualizer(nextVisualizer));
    try {
      await updateUserConfig({ pipelineVisualizer: nextVisualizer }).unwrap();
    } catch (err) {
      console.error("Failed to persist pipeline view mode:", err);
    }
  };

  // Active sources selected among currently enabled providers
  const activeSources = useMemo(() => {
    return enabledProviders.filter((p) => selectedSources[p.id]).map((p) => p.id);
  }, [enabledProviders, selectedSources]);

  const hasSelectedSources = activeSources.length > 0;

  // Fallback active tab to console if its provider was disabled
  useEffect(() => {
    if (activeTab !== "console") {
      const isStillEnabled = enabledProviders.some((p) => p.id === activeTab);
      if (!isStillEnabled) {
        setActiveTab("console");
      }
    }
  }, [enabledProviders, activeTab]);

  const [copiedLogs, setCopiedLogs] = useState(false);
  const logContainerRef = useRef<HTMLDivElement>(null);

  // Active running sources from backend status or current user selection
  const runningSources = (pipelineData?.sources && pipelineData.sources.length > 0)
    ? pipelineData.sources.map(s => s.toLowerCase())
    : activeSources;

  useEffect(() => {
    if (logContainerRef.current) {
      logContainerRef.current.scrollTop = logContainerRef.current.scrollHeight;
    }
  }, [logs, activeTab]);

  const handleCopyLogs = async () => {
    if (!logs) {
      toast.error("No terminal logs to copy.");
      return;
    }
    try {
      await navigator.clipboard.writeText(logs);
      setCopiedLogs(true);
      toast.success("Terminal logs copied to clipboard!");
      setTimeout(() => setCopiedLogs(false), 2000);
    } catch {
      toast.error("Failed to copy logs to clipboard.");
    }
  };

  const handleToggleSource = async (providerId: string) => {
    const nextVal = !selectedSources[providerId];
    dispatch(toggleSource(providerId));
    try {
      await updateUserConfig({
        selectedSources: {
          ...selectedSources,
          [providerId]: nextVal,
        },
      }).unwrap();
    } catch (err) {
      console.error("Failed to persist source selection:", err);
    }
  };

  const handleToggleAutoApply = async () => {
    if (!isEmailConfigured && !autoApply) {
      toast.error("Configure SMTP Email in Settings before enabling Auto-Apply.");
    }
    const nextVal = !autoApply;
    dispatch(setAutoApplyAction(nextVal));
    try {
      await updateUserConfig({ autoApply: nextVal }).unwrap();
    } catch (err) {
      console.error("Failed to persist auto-apply setting:", err);
    }
  };

  const handleStart = async (clearData: boolean = false) => {
    try {
      if (activeSources.length === 0) {
        toast.error("Please select at least one active source.");
        return;
      }

      await startPipeline({
        autoApply,
        clearData,
        sources: activeSources,
        config: { autoApply, clearData, sources: activeSources }
      } as any).unwrap();

      const sourceNames = activeSources.map(s => {
        const found = enabledProviders.find(p => p.id === s);
        return found ? found.name : s.charAt(0).toUpperCase() + s.slice(1);
      });
      const sourceLabel = sourceNames.join(" & ");

      toast.success(
        autoApply
          ? `${sourceLabel} scraper started with Auto-Apply enabled!`
          : `${sourceLabel} scraper started!`
      );
      refetchStatus();
      setActiveTab("console");
    } catch (error: any) {
      toast.error(error?.data?.error || "Failed to start pipeline");
    }
  };

  const handlePause = async () => {
    try {
      await pausePipeline().unwrap();
      toast.success("Pipeline paused");
      refetchStatus();
    } catch (error: any) {
      toast.error(error?.data?.error || "Failed to pause pipeline");
    }
  };

  const handleResume = async () => {
    try {
      await resumePipeline().unwrap();
      toast.success("Pipeline resumed");
      refetchStatus();
    } catch (error: any) {
      toast.error(error?.data?.error || "Failed to resume pipeline");
    }
  };

  // Helper for Start / Restart button label based on selected sources
  const getStartButtonLabel = () => {
    if (!hasSelectedSources) {
      return "Select a Source to Scrape";
    }
    const isRestart = status === "Failed";
    const prefix = isRestart ? "Restart" : "Start";

    if (activeSources.length === 1) {
      const found = enabledProviders.find(p => p.id === activeSources[0]);
      const name = found ? found.name : activeSources[0];
      return `${prefix} ${name} Scraper`;
    }
    return `${prefix} Scraper (All Sources)`;
  };

  const getStartButtonTooltip = () => {
    if (!hasSelectedSources) {
      return "Please select at least one source to begin scraping.";
    }
    if (activeSources.length === 1) {
      const found = enabledProviders.find(p => p.id === activeSources[0]);
      return `Scrapes and filters jobs exclusively from ${found ? found.name : activeSources[0]}`;
    }
    return "Scrapes and filters jobs concurrently across selected platforms";
  };

  const getStartButtonClass = () => {
    if (!hasSelectedSources) {
      return "bg-white/[0.04] text-slate-500 border border-white/[0.06] cursor-not-allowed";
    }
    if (status === "Failed") {
      return "bg-rose-600 hover:bg-rose-500 text-white cursor-pointer";
    }
    return "bg-blue-600 hover:bg-blue-500 text-white cursor-pointer";
  };

  const getRunningStatusLabel = () => {
    if (runningSources.length === 1) {
      const found = enabledProviders.find(p => p.id === runningSources[0]);
      const name = found ? found.name : runningSources[0];
      return `Running ${name} Scraper...`;
    }
    const names = runningSources.map(s => {
      const found = enabledProviders.find(p => p.id === s);
      return found ? found.name : s.charAt(0).toUpperCase() + s.slice(1);
    });
    return `Running Scraper (${names.join(" + ")})...`;
  };

  return (
    <div className="bg-[var(--surface)] border border-[var(--border-hairline)] rounded-xl p-4 sm:p-5 shadow-sm flex flex-col w-full min-w-0 space-y-4">
      <AuthRequiredBanner providers={pipelineData?.authRequired} message={pipelineData?.authMessage} />

      {/* Header & Controls Bar */}
      <div className="flex justify-between items-center flex-wrap gap-4 border-b border-white/[0.06] pb-4">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-8 h-8 shrink-0 rounded-lg bg-white/[0.04] border border-white/[0.08] text-slate-300 flex items-center justify-center">
            <Terminal className="w-4 h-4 text-slate-300" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-sm font-semibold text-white tracking-tight">Scraper & qualification pipeline</h2>
              <span className="text-[10px] font-mono px-2 py-0.5 rounded-md bg-white/[0.04] text-slate-400 border border-white/[0.08]">
                Tier 1 & 2
              </span>
            </div>
            <div className="flex items-center gap-2 mt-0.5">
              <span className="text-xs font-mono text-slate-500">Status:</span>
              {status === "Running" && (
                <span className="text-xs font-mono text-blue-400 flex items-center gap-1.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-blue-400 animate-pulse" />
                  {getRunningStatusLabel()}
                </span>
              )}
              {status === "Paused" && (
                <span className="text-xs font-mono text-amber-400 flex items-center gap-1.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-amber-400" />
                  Paused
                </span>
              )}
              {status === "Success" && (
                <span className="text-xs font-mono text-emerald-400 flex items-center gap-1.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                  Ready
                </span>
              )}
              {status === "Failed" && (
                <span className="text-xs font-mono text-rose-400 flex items-center gap-1.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-rose-400" />
                  Failed
                </span>
              )}
              {status === "Idle" && (
                <span className="text-xs font-mono text-slate-400 flex items-center gap-1.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-slate-500" />
                  Idle
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Global Pipeline Action Controls */}
        <div className="flex flex-wrap items-center gap-2.5">

          {/* Auto-Apply Toggle */}
          <div className="flex items-center gap-2 bg-black/20 px-3 py-1.5 rounded-lg border border-white/[0.08]" title="When on: automatically parses newly scraped jobs in background and sends emails to resolved HR contacts">
            <span className="text-xs font-medium text-slate-300">
              Auto-apply
            </span>
            <button
              onClick={handleToggleAutoApply}
              className={`w-8 h-4 rounded-full transition-colors relative flex items-center ${autoApply ? 'bg-blue-600' : 'bg-slate-700'}`}
            >
              <div className={`w-3 h-3 bg-white rounded-full shadow-sm absolute transition-transform ${autoApply ? 'translate-x-4' : 'translate-x-0.5'}`} />
            </button>
          </div>

          {/* Sources Checkboxes */}
          <div className={`flex flex-wrap items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs transition-colors max-w-full ${!hasSelectedSources
              ? "bg-black/20 border-amber-500/40"
              : "bg-black/20 border-white/[0.08]"
            }`}>
            <span className="text-[10px] uppercase font-mono tracking-wider text-slate-500 mr-0.5">Sources:</span>

            {enabledProviders.map((provider) => {
              const isSelected = Boolean(selectedSources[provider.id]);
              return (
                <label
                  key={provider.id}
                  title={status === "Running" ? "Cannot change sources while scraper is running" : `Toggle ${provider.name} as scraper source`}
                  className={`flex items-center gap-1.5 px-2 py-0.5 rounded-md cursor-pointer text-xs transition-colors ${isSelected
                      ? "text-slate-100 bg-white/[0.08] border border-white/[0.12] font-medium"
                      : "text-slate-400 hover:text-slate-200 border border-transparent"
                    } ${isLoading || status === "Running" ? "cursor-not-allowed opacity-60" : ""}`}
                >
                  <input
                    type="checkbox"
                    checked={isSelected}
                    onChange={() => handleToggleSource(provider.id)}
                    className="w-3.5 h-3.5 rounded cursor-pointer bg-black/40 border-slate-700 text-blue-500 focus:ring-0"
                    disabled={isLoading || status === "Running"}
                  />
                  {provider.name}
                </label>
              );
            })}

            {!hasSelectedSources && (
              <span className="text-[10px] text-amber-400 font-medium flex items-center gap-1 ml-1" title="Please check at least one source">
                <AlertCircle size={12} />
                None selected
              </span>
            )}
          </div>

          {/* Action Trigger Buttons */}
          {status === "Running" ? (
            <button
              onClick={handlePause}
              disabled={isLoading}
              className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg font-medium text-xs transition-colors bg-amber-600 hover:bg-amber-500 text-white"
            >
              <Pause className="w-3.5 h-3.5" />
              Pause
            </button>
          ) : status === "Paused" ? (
            <div className="flex items-center gap-2">
              <button
                onClick={handleResume}
                disabled={isLoading}
                className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg font-medium text-xs transition-colors bg-emerald-600 hover:bg-emerald-500 text-white"
              >
                <Play className="w-3.5 h-3.5 fill-current" />
                Resume
              </button>
              <button
                onClick={() => {
                  if (!hasSelectedSources) {
                    toast.error("Please select at least one source (LinkedIn, Indeed, Hirist, or Naukri).");
                    return;
                  }
                  handleStart(true);
                }}
                disabled={isLoading || !hasSelectedSources}
                title={
                  !hasSelectedSources
                    ? "Select a source to restart scraper"
                    : activeSources.length === 1
                      ? `Clear data & restart ${enabledProviders.find(p => p.id === activeSources[0])?.name || activeSources[0]} scraper`
                      : "Clear data & restart (all sources)"
                }
                className={`p-1.5 rounded-lg transition-colors border ${hasSelectedSources
                    ? "bg-white/[0.04] text-slate-300 border-white/[0.08] hover:bg-white/[0.08]"
                    : "bg-white/[0.02] text-slate-600 border-white/[0.04] cursor-not-allowed opacity-50"
                  }`}
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <button
                onClick={() => {
                  if (!hasSelectedSources) {
                    toast.error("Please select at least one source (LinkedIn, Indeed, Hirist, or Naukri).");
                    return;
                  }
                  handleStart(false);
                }}
                disabled={isLoading || !hasSelectedSources}
                title={getStartButtonTooltip()}
                className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg font-medium text-xs transition-colors ${getStartButtonClass()}`}
              >
                {!hasSelectedSources ? (
                  <AlertCircle className="w-3.5 h-3.5 text-amber-400" />
                ) : status === "Failed" ? (
                  <RotateCcw className="w-3.5 h-3.5" />
                ) : (
                  <Play className="w-3.5 h-3.5 fill-current" />
                )}
                {getStartButtonLabel()}
              </button>
            </div>
          )}

        </div>
      </div>

      {/* Provider & Console Tabs Navigation */}
      <div className="flex items-center justify-between gap-3 border-b border-white/[0.06] pb-2">
        <div className="flex items-center gap-1.5 overflow-x-auto min-w-0 pb-1 [&>button]:whitespace-nowrap [&>button]:shrink-0">
          <button
            onClick={() => setActiveTab("console")}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5 transition-colors ${activeTab === "console"
                ? "bg-white/[0.08] text-white border border-white/[0.1]"
                : "text-slate-400 hover:text-slate-200 hover:bg-white/[0.03] border border-transparent"
              }`}
          >
            <Terminal size={14} />
            Execution console
          </button>

          {enabledProviders.map((provider) => {
            const isSelected = Boolean(selectedSources[provider.id]);
            const isActive = activeTab === provider.id;

            return (
              <button
                key={provider.id}
                onClick={() => setActiveTab(provider.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5 transition-colors ${isActive
                    ? "bg-white/[0.08] text-white border border-white/[0.1]"
                    : "text-slate-400 hover:text-slate-200 hover:bg-white/[0.03] border border-transparent"
                  }`}
              >
                <Sliders size={14} />
                {provider.name} rules
                {isSelected && (
                  <span className="w-1.5 h-1.5 rounded-full bg-blue-400" title="Active source" />
                )}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {activeTab === "console" && (
            <div
              className="inline-flex items-center gap-0.5 bg-black/30 p-0.5 rounded-lg border border-white/[0.08]"
              role="group"
              aria-label="Pipeline visualization mode"
            >
              <button
                type="button"
                onClick={() => handleQuickViewModeChange("terminal")}
                title="Terminal Logs view"
                className={`px-2 py-1 rounded-md text-[11px] font-medium flex items-center gap-1 transition-colors cursor-pointer ${
                  viewMode === "terminal"
                    ? "bg-white/[0.1] text-white"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                <Terminal size={12} />
                <span className="hidden sm:inline">Logs</span>
              </button>
              <button
                type="button"
                onClick={() => handleQuickViewModeChange("office_2d")}
                title="2D Worker Office view"
                className={`px-2 py-1 rounded-md text-[11px] font-medium flex items-center gap-1 transition-colors cursor-pointer ${
                  viewMode === "office_2d"
                    ? "bg-sky-500/20 text-sky-300 border border-sky-400/30"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                <Monitor size={12} />
                <span className="hidden sm:inline">2D Office</span>
              </button>
              <button
                type="button"
                onClick={() => handleQuickViewModeChange("split")}
                title="Split View (2D Office + Logs)"
                className={`px-2 py-1 rounded-md text-[11px] font-medium flex items-center gap-1 transition-colors cursor-pointer ${
                  viewMode === "split"
                    ? "bg-white/[0.1] text-white"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                <Columns2 size={12} />
                <span className="hidden md:inline">Split</span>
              </button>
            </div>
          )}

          <span className="text-[11px] font-mono text-slate-500 hidden xl:inline-flex shrink-0 items-center gap-1">
            <Info size={12} />
            Auto-applied during 2-tier filtering
          </span>
        </div>
      </div>

      {/* Tab 1: Execution Console (Terminal / 2D Office / Split) */}
      {activeTab === "console" && (
        <div className="space-y-3">
          {(viewMode === "office_2d" || viewMode === "split") && (
            <OfficePipelineVisualizer
              status={status}
              logs={logs}
              events={pipelineData?.events}
              sources={runningSources}
              authRequired={pipelineData?.authRequired}
              autoApply={autoApply}
              config={visualizerConfig}
              copiedLogs={copiedLogs}
              onCopyLogs={handleCopyLogs}
              compact={viewMode === "split"}
            />
          )}

          {(viewMode === "terminal" || viewMode === "split") && (
            <div className="relative">
              {logs && (
                <div className="absolute top-2.5 right-2.5 z-10">
                  <button
                    type="button"
                    onClick={handleCopyLogs}
                    className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-black/60 hover:bg-black/80 text-slate-300 hover:text-white border border-white/[0.08] text-xs font-medium transition-colors backdrop-blur-md cursor-pointer"
                    title="Copy terminal logs to clipboard"
                  >
                    {copiedLogs ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-400" />
                        <span className="text-emerald-400 font-medium">Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5 text-slate-400" />
                        <span>Copy logs</span>
                      </>
                    )}
                  </button>
                </div>
              )}
              <div
                ref={logContainerRef}
                className={`bg-black/50 rounded-lg p-4 pr-32 overflow-x-auto overflow-y-auto font-mono text-xs scrollbar-thin scrollbar-thumb-white/10 scrollbar-track-transparent text-emerald-400/90 border border-white/[0.08] relative w-full leading-relaxed ${
                  viewMode === "split" ? "h-[180px]" : "h-[340px]"
                }`}
              >
                {logs ? (
                  <pre className="whitespace-pre-wrap break-all">{logs}</pre>
                ) : (
                  <div className="text-slate-500 italic py-16 text-center space-y-2">
                    <Terminal className="w-6 h-6 text-slate-600 mx-auto" />
                    <p>No active scraper logs. Click <span className="text-slate-200 font-medium">Start scraper</span> to extract and filter jobs.</p>
                    <p className="text-[11px] text-slate-600 font-mono">Tier 1 filters irrelevant JDs in milliseconds. Tier 2 scores fit in seconds.</p>
                  </div>
                )}
              </div>
            </div>
          )}

          {status === "Failed" && (
            <div className="p-3 bg-rose-950/40 border border-rose-800/40 rounded-lg flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 text-rose-400 mt-0.5 shrink-0" />
              <div>
                <h4 className="font-medium text-rose-200 text-xs">Scraper execution failed</h4>
                <p className="text-[11px] text-rose-300/80 mt-0.5">
                  Check the terminal logs above for traceback and error details.
                </p>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Tab 2: LinkedIn Configurator */}
      {activeTab === "linkedin" && (
        <div>
          <LinkedInConfigurator />
        </div>
      )}

      {/* Tab 3: Indeed Configurator */}
      {activeTab === "indeed" && (
        <div>
          <IndeedConfigurator />
        </div>
      )}

      {/* Tab 4: Hirist Configurator */}
      {activeTab === "hirist" && (
        <div>
          <HiristConfigurator />
        </div>
      )}

      {/* Tab 5: Naukri Configurator */}
      {activeTab === "naukri" && (
        <div>
          <NaukriConfigurator />
        </div>
      )}

      {/* Tab 6: Wellfound Configurator */}
      {activeTab === "wellfound" && (
        <div>
          <WellfoundConfigurator />
        </div>
      )}

      {/* Tab 7: MyGreenhouse Configurator */}
      {activeTab === "greenhouse" && (
        <div>
          <GreenhouseConfigurator />
        </div>
      )}

    </div>
  );
}

