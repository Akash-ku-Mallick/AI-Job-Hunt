"use client";

import { useState, useEffect, useRef } from "react";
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
  Zap
} from "lucide-react";
import toast from "react-hot-toast";
import {
  useGetPipelineStatusQuery,
  useStartPipelineMutation,
  usePausePipelineMutation,
  useResumePipelineMutation,
} from "@/lib/store/api/pipelineApi";
import { useGetEmailConfigQuery } from "@/lib/store/api/emailConfigApi";
import LinkedInConfigurator from "@/components/ui/LinkedInConfigurator";
import IndeedConfigurator from "@/components/ui/IndeedConfigurator";

type ActiveTab = "console" | "linkedin" | "indeed";

export default function PipelineRunner() {
  const [activeTab, setActiveTab] = useState<ActiveTab>("console");
  const { data: pipelineData, refetch: refetchStatus } = useGetPipelineStatusQuery();
  const { data: emailConfigData } = useGetEmailConfigQuery();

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

  const [autoApply, setAutoApply] = useState(false);
  const [sources, setSources] = useState({ linkedin: true, indeed: false });
  const logContainerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (logContainerRef.current) {
      logContainerRef.current.scrollTop = logContainerRef.current.scrollHeight;
    }
  }, [logs, activeTab]);

  const handleStart = async (clearData: boolean = false) => {
    try {
      const activeSources = Object.keys(sources).filter(s => sources[s as keyof typeof sources]);
      if (activeSources.length === 0) {
        toast.error("Please select at least one source (LinkedIn or Indeed).");
        return;
      }

      await startPipeline({ config: { autoApply, clearData, sources: activeSources } }).unwrap();
      toast.success(autoApply ? "Pipeline started with Auto-Apply enabled!" : "Scraping & filtering pipeline started!");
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

  return (
    <div className="bg-slate-900/80 border border-slate-800/80 rounded-3xl p-6 shadow-xl flex flex-col w-full space-y-5">
      {/* Header & Controls Bar */}
      <div className="flex justify-between items-center flex-wrap gap-4 border-b border-slate-800 pb-5">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-indigo-500/10 border border-indigo-500/20 text-indigo-400 flex items-center justify-center">
            <Zap className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-lg font-bold text-white tracking-tight">AI Scraper & Smart Filter Engine</h2>
              <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-indigo-500/10 text-indigo-300 border border-indigo-500/20">
                2-Tier Fast Filter
              </span>
            </div>
            <div className="flex items-center gap-2 mt-0.5">
              <span className="text-xs font-mono text-slate-400">Status:</span>
              {status === "Running" && <span className="text-xs font-mono font-bold text-indigo-400 animate-pulse">Running Scraper...</span>}
              {status === "Paused" && <span className="text-xs font-mono font-bold text-amber-400 animate-pulse">Paused</span>}
              {status === "Success" && <span className="text-xs font-mono font-bold text-emerald-400 flex items-center gap-1"><CheckCircle className="w-3.5 h-3.5" /> Ready</span>}
              {status === "Failed" && <span className="text-xs font-mono font-bold text-rose-400 flex items-center gap-1"><AlertTriangle className="w-3.5 h-3.5" /> Failed</span>}
              {status === "Idle" && <span className="text-xs font-mono font-bold text-slate-500">Idle</span>}
            </div>
          </div>
        </div>

        {/* Global Pipeline Action Controls */}
        <div className="flex flex-wrap items-center gap-3">
          
          {/* Auto-Apply Toggle */}
          <div className="flex items-center gap-2.5 bg-slate-950 px-3.5 py-1.5 rounded-full border border-slate-800" title="When ON: automatically parses newly scraped jobs in background and sends emails to resolved HR contacts">
            <div className="flex flex-col">
              <span className="text-xs font-semibold text-slate-200 flex items-center gap-1">
                <Sparkles size={12} className={autoApply ? "text-emerald-400" : "text-slate-500"} />
                Auto-Apply
              </span>
            </div>
            <button
              onClick={() => {
                if (!isEmailConfigured && !autoApply) {
                  toast.error("Configure SMTP Email in Settings before enabling Auto-Apply.");
                }
                setAutoApply(!autoApply);
              }}
              className={`w-9 h-5 rounded-full transition-colors relative flex items-center ${autoApply ? 'bg-emerald-600' : 'bg-slate-700'}`}
            >
              <div className={`w-3.5 h-3.5 bg-white rounded-full shadow-sm absolute transition-transform ${autoApply ? 'translate-x-4' : 'translate-x-0.5'}`} />
            </button>
          </div>
          
          {/* Sources Checkboxes */}
          <div className="flex items-center gap-3 bg-slate-950 px-3.5 py-1.5 rounded-full border border-slate-800 text-xs">
            <span className="text-[10px] uppercase font-bold text-slate-500 mr-0.5">Sources:</span>
            <label className="flex items-center gap-1.5 cursor-pointer font-medium text-slate-300 hover:text-white transition-colors">
              <input 
                type="checkbox" 
                checked={sources.linkedin} 
                onChange={(e) => setSources(prev => ({ ...prev, linkedin: e.target.checked }))}
                className="w-3.5 h-3.5 rounded text-indigo-600 focus:ring-indigo-500 cursor-pointer bg-slate-900 border-slate-700"
                disabled={isLoading}
              />
              LinkedIn
            </label>
            <label className="flex items-center gap-1.5 cursor-pointer font-medium text-slate-300 hover:text-white transition-colors">
              <input 
                type="checkbox" 
                checked={sources.indeed} 
                onChange={(e) => setSources(prev => ({ ...prev, indeed: e.target.checked }))}
                className="w-3.5 h-3.5 rounded text-indigo-600 focus:ring-indigo-500 cursor-pointer bg-slate-900 border-slate-700"
                disabled={isLoading}
              />
              Indeed
            </label>
          </div>

          {/* Action Trigger Buttons */}
          {status === "Running" ? (
            <button
              onClick={handlePause}
              disabled={isLoading}
              className="flex items-center gap-1.5 px-4 py-2 rounded-full font-semibold text-xs transition-all bg-amber-600 hover:bg-amber-500 text-white shadow-lg shadow-amber-600/30 active:scale-95"
            >
              <Pause className="w-3.5 h-3.5" />
              Pause
            </button>
          ) : status === "Paused" ? (
            <div className="flex items-center gap-2">
              <button
                onClick={handleResume}
                disabled={isLoading}
                className="flex items-center gap-1.5 px-4 py-2 rounded-full font-semibold text-xs transition-all bg-emerald-600 hover:bg-emerald-500 text-white shadow-lg shadow-emerald-600/30 active:scale-95"
              >
                <Play className="w-3.5 h-3.5" />
                Resume
              </button>
              <button
                onClick={() => handleStart(true)}
                disabled={isLoading}
                title="Clear Data & Restart Scraper"
                className="p-2 rounded-full transition-all bg-rose-950/80 text-rose-300 border border-rose-800 hover:bg-rose-900 active:scale-90"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <button
                onClick={() => handleStart(false)}
                disabled={isLoading}
                className="flex items-center gap-1.5 px-5 py-2 rounded-full font-semibold text-xs transition-all bg-indigo-600 hover:bg-indigo-500 text-white shadow-lg shadow-indigo-600/30 active:scale-95"
              >
                {status === "Failed" ? <RotateCcw className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                {status === "Failed" ? "Restart Scraper" : "Start Scraper"}
              </button>
            </div>
          )}

        </div>
      </div>

      {/* Provider & Console Tabs Navigation */}
      <div className="flex items-center justify-between border-b border-slate-800 pb-2">
        <div className="flex items-center gap-2">
          <button
            onClick={() => setActiveTab("console")}
            className={`px-4 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-all ${
              activeTab === "console" 
                ? "bg-indigo-600/20 text-indigo-400 border border-indigo-500/30" 
                : "text-slate-400 hover:text-slate-200 hover:bg-slate-800/60"
            }`}
          >
            <Terminal size={14} />
            Execution Console
          </button>
          
          <button
            onClick={() => setActiveTab("linkedin")}
            className={`px-4 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-all ${
              activeTab === "linkedin" 
                ? "bg-indigo-600/20 text-indigo-400 border border-indigo-500/30" 
                : "text-slate-400 hover:text-slate-200 hover:bg-slate-800/60"
            }`}
          >
            <Sliders size={14} />
            LinkedIn Rules
          </button>

          <button
            onClick={() => setActiveTab("indeed")}
            className={`px-4 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-all ${
              activeTab === "indeed" 
                ? "bg-blue-600/20 text-blue-400 border border-blue-500/30" 
                : "text-slate-400 hover:text-slate-200 hover:bg-slate-800/60"
            }`}
          >
            <Sliders size={14} />
            Indeed Rules
          </button>
        </div>

        <span className="text-[11px] text-slate-500 hidden sm:inline-flex items-center gap-1">
          <Info size={12} />
          Configs are auto-applied during 2-tier filtering
        </span>
      </div>

      {/* Tab 1: Terminal Code Console */}
      {activeTab === "console" && (
        <div className="space-y-3">
          <div ref={logContainerRef} className="bg-slate-950 rounded-2xl p-4 overflow-x-auto overflow-y-auto font-mono text-xs text-emerald-400 h-[340px] border border-slate-800 shadow-inner relative w-full leading-relaxed">
            {logs ? (
              <pre className="whitespace-pre-wrap break-all">{logs}</pre>
            ) : (
              <div className="text-slate-500 italic py-16 text-center space-y-2">
                <Terminal className="w-8 h-8 text-slate-600 mx-auto" />
                <p>No active scraper logs. Click <span className="text-indigo-400 font-semibold">'Start Scraper'</span> to extract and filter jobs.</p>
                <p className="text-[11px] text-slate-600">Tier 1 rules filter irrelevant JDs in milliseconds. Tier 2 scores fit in seconds.</p>
              </div>
            )}
          </div>

          {status === "Failed" && (
            <div className="p-3.5 bg-rose-950/80 border border-rose-800/80 rounded-xl flex items-start gap-3">
              <AlertTriangle className="w-4 h-4 text-rose-400 mt-0.5 shrink-0" />
              <div>
                <h4 className="font-semibold text-rose-200 text-xs">Scraper Execution Failed</h4>
                <p className="text-[11px] text-rose-300 mt-0.5">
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

    </div>
  );
}

