'use client';

import React, { useState, useEffect } from 'react';
import {
  CheckCircle2,
  XCircle,
  AlertTriangle,
  RefreshCw,
  X,
  Database,
  Terminal,
  Cloud,
  Cpu,
  Mail,
  Globe,
  FileText,
  ShieldCheck,
  ChevronDown,
  ChevronUp,
  ExternalLink
} from 'lucide-react';
import { useAppDispatch, useAppSelector } from '@/lib/store/hooks';
import { dismissHealthCheck } from '@/lib/store/slices/uiSlice';

export interface HealthCheckItem {
  id: string;
  name: string;
  category: 'DATABASE' | 'PYTHON' | 'STORAGE' | 'AI' | 'EMAIL' | 'BROWSER' | 'RESUME' | 'AUTH';
  status: 'PASS' | 'WARN' | 'FAIL';
  required: boolean;
  message: string;
  details?: string;
  fixGuide?: string;
}

interface HealthResponse {
  timestamp: string;
  overallStatus: 'PASS' | 'WARN' | 'FAIL';
  passedCount: number;
  totalCount: number;
  checks: HealthCheckItem[];
}

export default function ConfigDiagnosticsModal() {
  const dispatch = useAppDispatch();
  const healthCheckDismissed = useAppSelector((state) => state.ui.healthCheckDismissed);
  const [mounted, setMounted] = useState(false);
  const [isOpen, setIsOpen] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [data, setData] = useState<HealthResponse | null>(null);
  const [expandedCheck, setExpandedCheck] = useState<string | null>(null);
  const [hasAutoOpened, setHasAutoOpened] = useState(false);

  const fetchHealth = async (manual = false) => {
    setIsLoading(true);
    try {
      const res = await fetch(manual ? '/api/system/health?refresh=1' : '/api/system/health');
      if (res.ok) {
        const json: HealthResponse = await res.json();
        setData(json);

        // Auto-open only when a REQUIRED check has failed, and only once per
        // browser session (sessionStorage remembers a prior dismissal).
        if (!manual && !hasAutoOpened) {
          const hasRequiredFailures = json.checks.some(
            (c) => c.status === 'FAIL' && c.required
          );
          let dismissedThisSession = false;
          try {
            dismissedThisSession = window.sessionStorage.getItem('configDiagnosticsDismissed') === '1';
          } catch {
            // sessionStorage unavailable (private mode, etc.) - fall back to not dismissed
          }
          if (hasRequiredFailures && !dismissedThisSession && !healthCheckDismissed) {
            setIsOpen(true);
            setHasAutoOpened(true);
          }
        }
      }
    } catch (err) {
      console.error('Failed to run configuration diagnostics:', err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    setMounted(true);
    fetchHealth(false);

    const handleOpenEvent = () => {
      setIsOpen(true);
      fetchHealth(true);
    };

    window.addEventListener('open-config-diagnostics', handleOpenEvent);
    return () => {
      window.removeEventListener('open-config-diagnostics', handleOpenEvent);
    };
  }, []);

  if (!mounted) return null;

  const handleClose = () => {
    setIsOpen(false);
    dispatch(dismissHealthCheck());
    try {
      window.sessionStorage.setItem('configDiagnosticsDismissed', '1');
    } catch {
      // ignore - sessionStorage unavailable
    }
  };

  const getCategoryIcon = (category: string) => {
    switch (category) {
      case 'DATABASE':
        return <Database size={16} className="text-emerald-400" />;
      case 'PYTHON':
        return <Terminal size={16} className="text-indigo-400" />;
      case 'STORAGE':
        return <Cloud size={16} className="text-cyan-400" />;
      case 'AI':
        return <Cpu size={16} className="text-purple-400" />;
      case 'EMAIL':
        return <Mail size={16} className="text-blue-400" />;
      case 'BROWSER':
        return <Globe size={16} className="text-amber-400" />;
      case 'RESUME':
        return <FileText size={16} className="text-teal-400" />;
      case 'AUTH':
        return <ShieldCheck size={16} className="text-rose-400" />;
      default:
        return <CheckCircle2 size={16} className="text-slate-400" />;
    }
  };

  return (
    <>
      {/* Persistent Floating Health Trigger Badge */}
      <div className="fixed bottom-4 right-4 z-40">
        <button
          onClick={() => {
            setIsOpen(true);
            fetchHealth(true);
          }}
          className={`flex items-center gap-2 px-3.5 py-2 rounded-full text-xs font-semibold shadow-2xl backdrop-blur-md border transition-all active:scale-95 ${
            data?.overallStatus === 'FAIL'
              ? 'bg-rose-950/90 border-rose-700 text-rose-300 hover:bg-rose-900/90 shadow-rose-950/50 animate-pulse'
              : data?.overallStatus === 'WARN'
              ? 'bg-amber-950/90 border-amber-700 text-amber-300 hover:bg-amber-900/90 shadow-amber-950/50'
              : 'bg-slate-900/90 border-slate-700 text-emerald-400 hover:bg-slate-800 shadow-slate-950/50'
          }`}
          title="Click to view Local System Configuration Diagnostics"
        >
          {data?.overallStatus === 'FAIL' ? (
            <XCircle size={14} className="text-rose-400" />
          ) : data?.overallStatus === 'WARN' ? (
            <AlertTriangle size={14} className="text-amber-400" />
          ) : (
            <CheckCircle2 size={14} className="text-emerald-400" />
          )}
          <span>
            Config Health:{' '}
            <strong className="font-mono">
              {data ? `${data.passedCount}/${data.totalCount}` : 'Checking...'}
            </strong>
          </span>
        </button>
      </div>

      {/* Diagnostics Modal Dialog */}
      {isOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="bg-slate-900 border border-slate-800 w-full max-w-3xl rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
            
            {/* Modal Header */}
            <div className="p-6 border-b border-slate-800 flex items-center justify-between bg-slate-950/50">
              <div className="space-y-1">
                <div className="flex items-center gap-2.5">
                  <h2 className="text-lg sm:text-xl font-extrabold text-white tracking-tight">
                    Local Configuration Diagnostics
                  </h2>
                  {data && (
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-[11px] font-mono font-bold uppercase tracking-wider border ${
                        data.overallStatus === 'PASS'
                          ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400'
                          : data.overallStatus === 'WARN'
                          ? 'bg-amber-500/10 border-amber-500/30 text-amber-400'
                          : 'bg-rose-500/10 border-rose-500/30 text-rose-400'
                      }`}
                    >
                      {data.overallStatus === 'PASS'
                        ? 'Operational'
                        : data.overallStatus === 'WARN'
                        ? 'Setup Warnings'
                        : 'Action Required'}
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-400">
                  Real-time validation of database connections, Python runtime, Cloudinary storage, and API keys.
                </p>
              </div>

              <div className="flex items-center gap-2">
                <button
                  onClick={() => fetchHealth(true)}
                  disabled={isLoading}
                  className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 transition-colors disabled:opacity-50"
                  title="Re-run Diagnostics"
                >
                  <RefreshCw size={15} className={isLoading ? 'animate-spin text-cyan-400' : ''} />
                </button>
                <button
                  onClick={handleClose}
                  className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 transition-colors"
                >
                  <X size={15} />
                </button>
              </div>
            </div>

            {/* Checks List Body */}
            <div className="p-6 overflow-y-auto space-y-3.5 divide-y divide-slate-800/40">
              {isLoading && !data && (
                <div className="py-12 flex flex-col items-center justify-center gap-3 text-slate-400 text-xs">
                  <RefreshCw size={24} className="animate-spin text-cyan-400" />
                  <span>Scanning local configs, virtualenv, and database connections...</span>
                </div>
              )}

              {data?.checks.map((check) => {
                const isExpanded = expandedCheck === check.id || check.status === 'FAIL';
                return (
                  <div
                    key={check.id}
                    className={`pt-3.5 first:pt-0 rounded-2xl p-4 transition-all border ${
                      check.status === 'FAIL'
                        ? 'bg-rose-950/20 border-rose-800/50'
                        : check.status === 'WARN'
                        ? 'bg-amber-950/20 border-amber-800/40'
                        : 'bg-slate-950/40 border-slate-800/60'
                    }`}
                  >
                    <div
                      className="flex items-start justify-between gap-3 cursor-pointer select-none"
                      onClick={() => setExpandedCheck(isExpanded ? null : check.id)}
                    >
                      <div className="flex items-start gap-3">
                        <div className="mt-0.5">
                          {check.status === 'PASS' ? (
                            <CheckCircle2 size={18} className="text-emerald-400" />
                          ) : check.status === 'WARN' ? (
                            <AlertTriangle size={18} className="text-amber-400" />
                          ) : (
                            <XCircle size={18} className="text-rose-400" />
                          )}
                        </div>
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-bold text-slate-200">{check.name}</span>
                            <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-800 text-slate-400">
                              {check.category}
                            </span>
                            {check.required && (
                              <span className="text-[9px] uppercase font-bold text-rose-400">Required</span>
                            )}
                          </div>
                          <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                            {check.message}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <span
                          className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded-full ${
                            check.status === 'PASS'
                              ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20'
                              : check.status === 'WARN'
                              ? 'bg-amber-500/10 text-amber-400 border border-amber-500/20'
                              : 'bg-rose-500/10 text-rose-400 border border-rose-500/20'
                          }`}
                        >
                          {check.status}
                        </span>
                        {check.fixGuide && (
                          <button className="text-slate-500 hover:text-slate-300">
                            {isExpanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Expandable Details & Fix Guide */}
                    {isExpanded && (check.details || check.fixGuide) && (
                      <div className="mt-3.5 pt-3 border-t border-slate-800/80 space-y-2 text-xs">
                        {check.details && (
                          <div className="p-2.5 rounded-xl bg-slate-900/90 font-mono text-[11px] text-slate-300">
                            {check.details}
                          </div>
                        )}
                        {check.fixGuide && (
                          <div className="p-3 rounded-xl bg-rose-950/40 border border-rose-900/60 text-rose-200">
                            <strong className="block text-[11px] uppercase tracking-wider text-rose-400 font-bold mb-1">
                              Why it failed & How to fix:
                            </strong>
                            <p className="text-xs leading-relaxed">{check.fixGuide}</p>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Modal Footer */}
            <div className="p-4 sm:p-5 border-t border-slate-800 bg-slate-950/60 flex flex-col sm:flex-row items-center justify-between gap-3">
              <div className="text-xs text-slate-400 text-center sm:text-left">
                Configs loaded from <code className="text-cyan-400 font-mono">.env</code> in workspace root.
              </div>
              <div className="flex items-center gap-3 w-full sm:w-auto">
                <button
                  onClick={() => fetchHealth(true)}
                  disabled={isLoading}
                  className="flex-1 sm:flex-none px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold flex items-center justify-center gap-2 transition-all disabled:opacity-50"
                >
                  <RefreshCw size={13} className={isLoading ? 'animate-spin' : ''} />
                  Re-Test Configs
                </button>
                <button
                  onClick={handleClose}
                  className="flex-1 sm:flex-none px-5 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-bold shadow-lg shadow-cyan-600/30 transition-all active:scale-95"
                >
                  Proceed to App
                </button>
              </div>
            </div>

          </div>
        </div>
      )}
    </>
  );
}
