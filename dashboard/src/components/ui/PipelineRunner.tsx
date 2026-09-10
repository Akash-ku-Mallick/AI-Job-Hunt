"use client";

import { useState, useEffect, useRef } from "react";
import { Terminal, Play, RotateCcw, AlertTriangle, CheckCircle, Pause } from "lucide-react";
import toast from "react-hot-toast";
import {
  useGetPipelineStatusQuery,
  useStartPipelineMutation,
  usePausePipelineMutation,
  useResumePipelineMutation,
} from "@/lib/store/api/pipelineApi";
import { useGetEmailConfigQuery } from "@/lib/store/api/emailConfigApi";

export default function PipelineRunner() {
  const currentStatus = (useGetPipelineStatusQuery(undefined, { skip: true }).data)?.status || "Idle";
  const pollRate = currentStatus === "Running" ? 1000 : 5000;

  const { data: pipelineData, refetch: refetchStatus } = useGetPipelineStatusQuery(undefined, {
    pollingInterval: pollRate,
  });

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
  }, [logs]);

  const handleStart = async (clearData: boolean = false) => {
    try {
      const activeSources = Object.keys(sources).filter(s => sources[s as keyof typeof sources]);
      if (activeSources.length === 0) {
        toast.error("Please select at least one source (LinkedIn or Indeed).");
        return;
      }

      await startPipeline({ config: { autoApply, clearData, sources: activeSources } }).unwrap();
      toast.success("Pipeline started!");
      refetchStatus();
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
    <div className="bg-slate-900/80 border border-slate-800/80 rounded-3xl p-6 shadow-xl flex flex-col w-full max-h-[520px]">
      <div className="flex justify-between items-center mb-4 flex-wrap gap-4 border-b border-slate-800 pb-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-indigo-500/10 border border-indigo-500/20 text-indigo-400 flex items-center justify-center">
            <Terminal className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-lg font-bold text-white tracking-tight">Background AI Pipeline Process</h2>
            <div className="flex items-center gap-2 mt-0.5">
              <span className="text-xs font-mono text-slate-400">Status:</span>
              {status === "Running" && <span className="text-xs font-mono font-bold text-indigo-400 animate-pulse">Running...</span>}
              {status === "Paused" && <span className="text-xs font-mono font-bold text-amber-400 animate-pulse">Paused</span>}
              {status === "Success" && <span className="text-xs font-mono font-bold text-emerald-400 flex items-center gap-1"><CheckCircle className="w-3.5 h-3.5" /> Success</span>}
              {status === "Failed" && <span className="text-xs font-mono font-bold text-rose-400 flex items-center gap-1"><AlertTriangle className="w-3.5 h-3.5" /> Failed</span>}
              {status === "Idle" && <span className="text-xs font-mono font-bold text-slate-500">Idle</span>}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-4">
          
          {/* Auto-Apply Toggle */}
          <div className="flex items-center gap-2 bg-slate-950 px-3 py-1.5 rounded-full border border-slate-800">
            <span className="text-xs font-medium text-slate-300">Auto-Apply</span>
            <button
              onClick={() => {
                if (!isEmailConfigured) {
                  toast.error("Configure SMTP Email in Configs before enabling Auto-Apply.");
                  return;
                }
                setAutoApply(!autoApply);
              }}
              className={`w-10 h-5 rounded-full transition-colors relative flex items-center ${autoApply ? 'bg-emerald-600' : 'bg-slate-700'} ${!isEmailConfigured ? 'opacity-50 cursor-not-allowed' : ''}`}
            >
              <div className={`w-4 h-4 bg-white rounded-full shadow-sm absolute transition-transform ${autoApply ? 'translate-x-5' : 'translate-x-0.5'}`} />
            </button>
          </div>
          
          {/* Sources Checkboxes */}
          <div className="flex items-center gap-3 bg-slate-950 px-3 py-1.5 rounded-full border border-slate-800 text-xs">
            <label className="flex items-center gap-1.5 cursor-pointer font-medium text-slate-300">
              <input 
                type="checkbox" 
                checked={sources.linkedin} 
                onChange={(e) => setSources(prev => ({ ...prev, linkedin: e.target.checked }))}
                className="w-3.5 h-3.5 rounded text-indigo-600 focus:ring-indigo-500 cursor-pointer bg-slate-900 border-slate-700"
                disabled={isLoading}
              />
              LinkedIn
            </label>
            <label className="flex items-center gap-1.5 cursor-pointer font-medium text-slate-300">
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
                title="Clear Data & Restart Pipeline"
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
                className="flex items-center gap-1.5 px-4 py-2 rounded-full font-semibold text-xs transition-all bg-indigo-600 hover:bg-indigo-500 text-white shadow-lg shadow-indigo-600/30 active:scale-95"
              >
                {status === "Failed" || status === "Success" ? <RotateCcw className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                {status === "Failed" ? "Restart Pipeline" : "Start Pipeline"}
              </button>
            </div>
          )}

        </div>
      </div>

      {/* Terminal Code Console */}
      <div ref={logContainerRef} className="flex-1 bg-slate-950 rounded-2xl p-4 overflow-x-auto overflow-y-auto font-mono text-xs text-emerald-400 h-[340px] border border-slate-800 shadow-inner relative w-full leading-relaxed">
        {logs ? (
          <pre className="whitespace-pre-wrap break-all">{logs}</pre>
        ) : (
          <div className="text-slate-500 italic py-10 text-center">No logs available. Click 'Start Pipeline' to begin background execution.</div>
        )}
      </div>

      {status === "Failed" && (
        <div className="mt-3 p-3.5 bg-rose-950/80 border border-rose-800/80 rounded-xl flex items-start gap-3">
          <AlertTriangle className="w-4 h-4 text-rose-400 mt-0.5 shrink-0" />
          <div>
            <h4 className="font-semibold text-rose-200 text-xs">Pipeline Execution Failed</h4>
            <p className="text-[11px] text-rose-300 mt-0.5">
              Check the terminal logs above for error traceback.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
