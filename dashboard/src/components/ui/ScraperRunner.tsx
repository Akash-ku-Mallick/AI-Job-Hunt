"use client";

import { useState, useEffect, useRef } from "react";
import { SearchCode, Play, RotateCcw, AlertTriangle, CheckCircle, ShieldAlert, Square, Terminal } from "lucide-react";
import toast from "react-hot-toast";

export default function ScraperRunner() {
  const [status, setStatus] = useState<string>("Idle");
  const [logs, setLogs] = useState<string>("");
  const [isLoading, setIsLoading] = useState(false);
  const logEndRef = useRef<HTMLDivElement>(null);

  const fetchStatus = async () => {
    try {
      const res = await fetch("/api/scraper/status");
      if (res.ok) {
        const data = await res.json();
        setStatus(data.status);
        setLogs(data.logs);
      }
    } catch (error) {
      console.error("Failed to fetch scraper status", error);
    }
  };

  useEffect(() => {
    fetchStatus();
    const interval = setInterval(fetchStatus, 2000);
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    if (logEndRef.current) {
      logEndRef.current.scrollIntoView({ behavior: "smooth" });
    }
  }, [logs]);

  const handleStart = async () => {
    setIsLoading(true);
    try {
      await fetch("/api/scraper/start", {
        method: "POST",
      });
      setStatus("Running");
      setLogs("");
      fetchStatus();
      toast.success("Authenticated scraper launched!");
    } catch (error) {
      toast.error("Failed to start scraper");
    } finally {
      setIsLoading(false);
    }
  };

  const handleStop = async () => {
    setIsLoading(true);
    try {
      await fetch("/api/scraper/start", {
        method: "DELETE",
      });
      setStatus("Idle");
      fetchStatus();
      toast.success("Scraper session stopped.");
    } catch (error) {
      toast.error("Failed to stop scraper");
    } finally {
      setIsLoading(false);
    }
  };

  const isRunning = status === "Running";

  return (
    <div className="bg-slate-900/80 border border-slate-800/80 rounded-3xl p-6 shadow-xl flex flex-col h-full w-full space-y-4">
      
      {/* Top Controls Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-800 pb-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-blue-500/10 border border-blue-500/20 text-blue-400 flex items-center justify-center">
            <SearchCode className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-lg font-bold text-white tracking-tight">Stealth Browser Scraper Engine</h2>
            <div className="flex items-center gap-2 mt-0.5">
              <span className="text-xs font-mono text-slate-400">Status:</span>
              {status === "Running" && <span className="text-xs font-mono font-bold text-blue-400 animate-pulse">Running...</span>}
              {status === "Success" && <span className="text-xs font-mono font-bold text-emerald-400 flex items-center gap-1"><CheckCircle className="w-3.5 h-3.5" /> Finished</span>}
              {status === "Failed" && <span className="text-xs font-mono font-bold text-rose-400 flex items-center gap-1"><AlertTriangle className="w-3.5 h-3.5" /> Failed</span>}
              {status === "Idle" && <span className="text-xs font-mono font-bold text-slate-500">Idle</span>}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-3 self-end sm:self-center">
          {isRunning && (
            <button
              onClick={handleStop}
              disabled={isLoading}
              className="px-4 py-2 rounded-full bg-rose-600 hover:bg-rose-500 text-white font-semibold text-xs uppercase tracking-wider flex items-center gap-1.5 shadow-lg shadow-rose-600/30 active:scale-95 transition-all"
            >
              <Square size={13} fill="currentColor" />
              Stop Engine
            </button>
          )}

          <button
            onClick={handleStart}
            disabled={isRunning || isLoading}
            className={`px-5 py-2 rounded-full font-semibold text-xs uppercase tracking-wider flex items-center gap-1.5 shadow-lg transition-all active:scale-95 ${
              isRunning
                ? "bg-slate-800 text-slate-500 cursor-not-allowed border border-slate-700"
                : "bg-blue-600 hover:bg-blue-500 text-white shadow-blue-600/30"
            }`}
          >
            {status === "Failed" || status === "Success" ? <RotateCcw size={14} /> : <Play size={14} />}
            {status === "Failed" ? "Restart Scraper" : "Run Scraper"}
          </button>
        </div>
      </div>

      {/* Anti-Bot Safeguard Card */}
      <div className="bg-slate-950/80 border border-blue-900/60 rounded-2xl p-4 flex gap-3 items-start text-xs text-slate-300">
        <ShieldAlert className="w-5 h-5 text-blue-400 shrink-0 mt-0.5" />
        <div className="space-y-1">
          <h4 className="font-semibold text-blue-300">Stealth Mode Active</h4>
          <p className="text-slate-400 leading-relaxed">
            Randomized delay intervals (3-12 seconds) protect authenticated LinkedIn & Indeed sessions.
          </p>
        </div>
      </div>

      {/* Scraper Terminal Output */}
      <div className="flex-1 bg-slate-950 rounded-2xl p-4 overflow-x-auto overflow-y-auto font-mono text-xs text-blue-300 min-h-[420px] max-h-[550px] border border-slate-800 shadow-inner relative w-full leading-relaxed">
        {logs ? (
          <pre className="whitespace-pre-wrap break-all">{logs}</pre>
        ) : (
          <div className="text-slate-500 flex flex-col items-center justify-center h-full gap-2 py-20">
            <Terminal className="w-8 h-8 opacity-40 text-blue-400" />
            <p className="text-xs text-slate-400">No scraper activity recorded. Click 'Run Scraper' to launch.</p>
          </div>
        )}
        <div ref={logEndRef} />
      </div>

    </div>
  );
}
