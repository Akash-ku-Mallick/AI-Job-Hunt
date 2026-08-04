"use client";

import { useState, useEffect, useRef } from "react";
import { Terminal, Play, RotateCcw, AlertTriangle, CheckCircle, Pause } from "lucide-react";
import toast from "react-hot-toast";

export default function PipelineRunner() {
  const [status, setStatus] = useState<string>("Idle");
  const [logs, setLogs] = useState<string>("");
  const [isLoading, setIsLoading] = useState(false);
  const [autoApply, setAutoApply] = useState(false);
  const [sources, setSources] = useState({ linkedin: true, indeed: false });
  const [isEmailConfigured, setIsEmailConfigured] = useState(false);
  const logContainerRef = useRef<HTMLDivElement>(null);
  const fetchStatus = async () => {
    try {
      const res = await fetch("/api/pipeline/status");
      if (res.ok) {
        const data = await res.json();
        setStatus(data.status);
        setLogs(data.logs);
      }
    } catch (error) {
      console.error("Failed to fetch pipeline status", error);
    }
  };

  useEffect(() => {
    fetchStatus();
    // Fetch email config status once on mount
    fetch("/api/email-config")
      .then(res => res.json())
      .then(data => setIsEmailConfigured(!!data.testPassed))
      .catch(() => setIsEmailConfigured(false));
      
    // Poll every 2 seconds
    const interval = setInterval(fetchStatus, 2000);
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    // Auto-scroll to bottom of logs
    if (logContainerRef.current) {
      logContainerRef.current.scrollTop = logContainerRef.current.scrollHeight;
    }
  }, [logs]);

  const handleStart = async (clearData: boolean = false) => {
    setIsLoading(true);
    try {
      const activeSources = Object.keys(sources).filter(s => sources[s as keyof typeof sources]);
      if (activeSources.length === 0) {
        toast.error("Please select at least one source (LinkedIn or Indeed).");
        setIsLoading(false);
        return;
      }

      await fetch("/api/pipeline/start", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ autoApply, clearData, sources: activeSources })
      });
      setStatus("Running");
      setLogs(""); // Clear previous logs immediately
      fetchStatus();
    } catch (error) {
      toast.error("Failed to start pipeline");
    } finally {
      setIsLoading(false);
    }
  };

  const handlePause = async () => {
    setIsLoading(true);
    try {
      await fetch("/api/pipeline/pause", { method: "POST" });
      setStatus("Paused");
    } catch (error) {
      toast.error("Failed to pause pipeline");
    } finally {
      setIsLoading(false);
    }
  };

  const handleResume = async () => {
    setIsLoading(true);
    try {
      await fetch("/api/pipeline/resume", { method: "POST" });
      setStatus("Running");
    } catch (error) {
      toast.error("Failed to resume pipeline");
    } finally {
      setIsLoading(false);
    }
  };

  const isRunning = status === "Running";

  return (
    <div className="bg-white p-6 rounded-2xl shadow-sm border border-gray-100 flex flex-col h-full w-full max-w-full overflow-hidden max-h-[500px]">
      <div className="flex justify-between items-center mb-4 flex-wrap gap-4">
        <h2 className="text-xl font-bold flex items-center gap-2">
          <Terminal className="w-5 h-5 text-gray-700" />
          Background Process
        </h2>
        <div className="flex items-center gap-4">
          <div className="flex items-center gap-2">
            <span className="text-sm font-medium text-gray-500">Status:</span>
            {status === "Running" && <span className="text-sm font-bold text-blue-500 animate-pulse">Running...</span>}
            {status === "Paused" && <span className="text-sm font-bold text-amber-500 animate-pulse">Paused</span>}
            {status === "Success" && <span className="text-sm font-bold text-green-500 flex items-center gap-1"><CheckCircle className="w-4 h-4" /> Success</span>}
            {status === "Failed" && <span className="text-sm font-bold text-red-500 flex items-center gap-1"><AlertTriangle className="w-4 h-4" /> Failed</span>}
            {status === "Idle" && <span className="text-sm font-bold text-gray-400">Idle</span>}
          </div>
          <div className="flex items-center gap-3 mr-4">
            <span className="text-sm font-medium text-gray-700">Auto-Apply</span>
            <button
              onClick={() => {
                if (!isEmailConfigured) {
                  toast.error("You must configure your email and send a successful test email in the Email Configuration card before enabling Auto-Apply.");
                  return;
                }
                setAutoApply(!autoApply);
              }}
              className={`w-12 h-6 rounded-full transition-colors relative flex items-center ${autoApply ? 'bg-green-500' : 'bg-gray-300'} ${!isEmailConfigured ? 'opacity-50 cursor-not-allowed' : ''}`}
            >
              <div className={`w-5 h-5 bg-white rounded-full shadow-sm absolute transition-transform ${autoApply ? 'translate-x-6' : 'translate-x-1'}`} />
            </button>
          </div>
          
          {/* Sources Checkboxes */}
          <div className="flex items-center gap-4 mr-4">
            <label className="flex items-center gap-2 cursor-pointer text-sm font-medium text-gray-700">
              <input 
                type="checkbox" 
                checked={sources.linkedin} 
                onChange={(e) => setSources(prev => ({ ...prev, linkedin: e.target.checked }))}
                className="w-4 h-4 rounded text-blue-600 focus:ring-blue-500 cursor-pointer"
                disabled={isLoading}
              />
              LinkedIn
            </label>
            <label className="flex items-center gap-2 cursor-pointer text-sm font-medium text-gray-700">
              <input 
                type="checkbox" 
                checked={sources.indeed} 
                onChange={(e) => setSources(prev => ({ ...prev, indeed: e.target.checked }))}
                className="w-4 h-4 rounded text-blue-600 focus:ring-blue-500 cursor-pointer"
                disabled={isLoading}
              />
              Indeed
            </label>
          </div>
          {status === "Running" ? (
            <button
              onClick={handlePause}
              disabled={isLoading}
              className="flex items-center gap-2 px-4 py-2 rounded-lg font-medium text-sm transition-colors bg-amber-500 text-white hover:bg-amber-600 shadow-sm"
            >
              <Pause className="w-4 h-4" />
              Pause Pipeline
            </button>
          ) : status === "Paused" ? (
            <div className="flex items-center gap-2">
              <button
                onClick={handleResume}
                disabled={isLoading}
                className="flex items-center gap-2 px-4 py-2 rounded-lg font-medium text-sm transition-colors bg-green-600 text-white hover:bg-green-700 shadow-sm"
              >
                <Play className="w-4 h-4" />
                Resume Pipeline
              </button>
              <button
                onClick={() => handleStart(true)}
                disabled={isLoading}
                title="Clear Data & Restart Pipeline"
                className="flex items-center justify-center p-2 rounded-lg transition-colors bg-red-100 text-red-600 hover:bg-red-200 shadow-sm"
              >
                <RotateCcw className="w-4 h-4" />
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <button
                onClick={() => handleStart(false)}
                disabled={isLoading}
                className="flex items-center gap-2 px-4 py-2 rounded-lg font-medium text-sm transition-colors bg-blue-600 text-white hover:bg-blue-700 shadow-sm"
              >
                {status === "Failed" || status === "Success" ? <RotateCcw className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                {status === "Failed" ? "Restart Pipeline" : "Start Pipeline"}
              </button>
              {(status === "Success" || status === "Failed" || status === "Idle") && (
                <button
                  onClick={() => handleStart(true)}
                  disabled={isLoading}
                  title="Clear Data & Restart Pipeline"
                  className="flex items-center justify-center p-2 rounded-lg transition-colors bg-red-100 text-red-600 hover:bg-red-200 shadow-sm"
                >
                  <RotateCcw className="w-4 h-4" />
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      <div ref={logContainerRef} className="flex-1 bg-gray-900 rounded-lg p-4 overflow-x-auto overflow-y-auto font-mono text-sm text-green-400 h-[400px] shadow-inner relative w-full">
        {logs ? (
          <pre className="whitespace-pre-wrap break-all">{logs}</pre>
        ) : (
          <div className="text-gray-500 italic">No logs available. Click 'Start Pipeline' to begin.</div>
        )}
      </div>

      {status === "Failed" && (
        <div className="mt-4 p-4 bg-red-50 border border-red-200 rounded-lg flex items-start gap-3">
          <AlertTriangle className="w-5 h-5 text-red-500 mt-0.5 shrink-0" />
          <div>
            <h4 className="font-semibold text-red-800">Pipeline Execution Failed</h4>
            <p className="text-sm text-red-600 mt-1">
              Check the terminal logs above for traceback and error details. Fix the issue and restart the pipeline.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
