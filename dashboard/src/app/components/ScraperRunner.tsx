"use client";

import { useState, useEffect, useRef } from "react";
import { SearchCode, Play, RotateCcw, AlertTriangle, CheckCircle, ShieldAlert, Square } from "lucide-react";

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
    // Poll every 2 seconds
    const interval = setInterval(fetchStatus, 2000);
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    // Auto-scroll to bottom of logs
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
      setLogs(""); // Clear previous logs immediately
      fetchStatus();
    } catch (error) {
      alert("Failed to start scraper");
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
    } catch (error) {
      alert("Failed to stop scraper");
    } finally {
      setIsLoading(false);
    }
  };

  const isRunning = status === "Running";

  return (
    <div className="bg-white p-6 rounded-2xl shadow-sm border border-gray-100 flex flex-col h-full w-full">
      <div className="flex justify-between items-center mb-6">
        <div>
          <h2 className="text-xl font-bold flex items-center gap-2">
            <SearchCode className="w-5 h-5 text-gray-700" />
            Authenticated Scraper
          </h2>
          <p className="text-sm text-gray-500 mt-1">
            Safely extract jobs using your personal browser session
          </p>
        </div>
        
        <div className="flex items-center gap-4">
          <div className="flex items-center gap-2 mr-4">
            <span className="text-sm font-medium text-gray-500">Status:</span>
            {status === "Running" && <span className="text-sm font-bold text-blue-500 animate-pulse">Running...</span>}
            {status === "Success" && <span className="text-sm font-bold text-green-500 flex items-center gap-1"><CheckCircle className="w-4 h-4" /> Finished</span>}
            {status === "Failed" && <span className="text-sm font-bold text-red-500 flex items-center gap-1"><AlertTriangle className="w-4 h-4" /> Failed</span>}
            {status === "Idle" && <span className="text-sm font-bold text-gray-400">Idle</span>}
          </div>
          
          <button
            onClick={handleStop}
            disabled={!isRunning || isLoading}
            className={`flex items-center gap-2 px-4 py-2.5 rounded-xl font-medium text-sm transition-colors ${!isRunning
              ? "bg-gray-100 text-gray-400 cursor-not-allowed hidden"
              : "bg-red-500 text-white hover:bg-red-600 shadow-sm"
              }`}
          >
            <Square className="w-4 h-4" fill="currentColor" />
            Stop
          </button>
          
          <button
            onClick={handleStart}
            disabled={isRunning || isLoading}
            className={`flex items-center gap-2 px-6 py-2.5 rounded-xl font-medium text-sm transition-colors ${isRunning
              ? "bg-gray-100 text-gray-400 cursor-not-allowed hidden"
              : "bg-indigo-600 text-white hover:bg-indigo-700 shadow-sm"
              }`}
          >
            {status === "Failed" || status === "Success" ? <RotateCcw className="w-4 h-4" /> : <Play className="w-4 h-4" />}
            {status === "Failed" ? "Restart Scraper" : "Run Scraper"}
          </button>
        </div>
      </div>

      <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 mb-6 flex gap-3 items-start">
        <ShieldAlert className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
        <div>
          <h4 className="font-semibold text-amber-800 text-sm">Anti-Bot Protection Active</h4>
          <p className="text-xs text-amber-700 mt-1">
            This module introduces randomized human-like delays (3-12 seconds) between interactions to protect your personal account from being flagged. Scraping will take longer than the previous unauthenticated method, but is significantly safer.
          </p>
        </div>
      </div>

      <div className="flex-1 bg-gray-900 rounded-xl p-5 overflow-x-auto overflow-y-auto font-mono text-sm text-green-400 h-[500px] shadow-inner relative w-full">
        {logs ? (
          <pre className="whitespace-pre-wrap break-all leading-relaxed">{logs}</pre>
        ) : (
          <div className="text-gray-500 flex flex-col items-center justify-center h-full gap-2">
            <SearchCode className="w-8 h-8 opacity-50" />
            <p>No scraper logs available. Click 'Run Scraper' to begin.</p>
          </div>
        )}
        <div ref={logEndRef} />
      </div>
    </div>
  );
}
