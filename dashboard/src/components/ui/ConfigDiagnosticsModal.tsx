'use client';

import React, { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import {
  CheckCircle2,
  XCircle,
  AlertTriangle,
  RefreshCw,
  X,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { useAppDispatch, useAppSelector } from '@/lib/store/hooks';
import { dismissHealthCheck } from '@/lib/store/slices/uiSlice';
import {
  useGetSystemHealthQuery,
  useLazyGetSystemHealthQuery,
  type SystemHealthCheckItem,
  type SystemHealthResponse,
} from '@/lib/store/api/systemApi';

export type HealthCheckItem = SystemHealthCheckItem;
type HealthResponse = SystemHealthResponse;

const emptySubscribe = () => () => {};

export default function ConfigDiagnosticsModal() {
  const dispatch = useAppDispatch();
  const healthCheckDismissed = useAppSelector((state) => state.ui.healthCheckDismissed);
  const mounted = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );
  const [manualOpen, setManualOpen] = useState<boolean | null>(null);
  const [manualData, setManualData] = useState<HealthResponse | null>(null);
  const [expandedCheck, setExpandedCheck] = useState<string | null>(null);
  const [dismissedLocally, setDismissedLocally] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    try {
      return window.sessionStorage.getItem('configDiagnosticsDismissed') === '1';
    } catch {
      return false;
    }
  });

  const { data: initialData, isFetching: initialFetching } = useGetSystemHealthQuery();
  const [triggerHealth, { isFetching: manualFetching }] = useLazyGetSystemHealthQuery();

  const data = manualData ?? initialData ?? null;
  const isLoading = initialFetching || manualFetching;
  const hasRequiredFailures = Boolean(data?.checks?.some((c) => c.status === 'FAIL' && c.required));
  const isOpen =
    manualOpen !== null
      ? manualOpen
      : hasRequiredFailures && !dismissedLocally && !healthCheckDismissed;

  const fetchHealth = useCallback(
    async (manual = false) => {
      try {
        const json = await triggerHealth({ refresh: manual }).unwrap();
        setManualData(json);
      } catch (err) {
        console.error('Failed to run configuration diagnostics:', err);
      }
    },
    [triggerHealth]
  );

  useEffect(() => {
    const handleOpenEvent = () => {
      setManualOpen(true);
      fetchHealth(true);
    };

    window.addEventListener('open-config-diagnostics', handleOpenEvent);
    return () => {
      window.removeEventListener('open-config-diagnostics', handleOpenEvent);
    };
  }, [fetchHealth]);

  if (!mounted) return null;

  const handleClose = () => {
    setManualOpen(false);
    setDismissedLocally(true);
    dispatch(dismissHealthCheck());
    try {
      window.sessionStorage.setItem('configDiagnosticsDismissed', '1');
    } catch {
      // ignore - sessionStorage unavailable
    }
  };

  return (
    <>
      {/* Persistent Floating Health Trigger (collapsed circle at rest, spring-expands on hover/focus) */}
      <div className="fixed bottom-4 right-4 z-40">
        <button
          type="button"
          onClick={() => {
            setManualOpen(true);
            fetchHealth(true);
          }}
          aria-label={
            data
              ? `Config Health ${data.passedCount} of ${data.totalCount}. Click to inspect diagnostics`
              : 'Checking configuration diagnostics'
          }
          title="Click to view Local System Configuration Diagnostics"
          className={`group/health relative flex items-center h-10 pl-[11px] pr-[11px] rounded-full text-xs font-semibold shadow-2xl backdrop-blur-md border cursor-pointer select-none transition-[transform,background-color,border-color,box-shadow] duration-300 ease-[cubic-bezier(0.34,1.56,0.64,1)] hover:-translate-y-0.5 hover:scale-[1.03] active:scale-90 active:translate-y-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400/60 ${
            data?.overallStatus === 'FAIL'
              ? 'bg-rose-950/90 border-rose-700/80 text-rose-300 hover:bg-rose-900/95 shadow-rose-950/50'
              : data?.overallStatus === 'WARN'
                ? 'bg-amber-950/90 border-amber-700/80 text-amber-300 hover:bg-amber-900/95 shadow-amber-950/50'
                : 'bg-slate-900/90 border-slate-700/90 text-emerald-400 hover:bg-slate-800/95 shadow-slate-950/50'
          }`}
        >
          <span className="relative shrink-0 w-4 h-4 flex items-center justify-center transition-transform duration-300 ease-[cubic-bezier(0.34,1.56,0.64,1)] group-hover/health:scale-110 group-active/health:scale-95">
            {isLoading && !data ? (
              <RefreshCw size={16} className="animate-spin text-blue-400" />
            ) : data?.overallStatus === 'FAIL' ? (
              <XCircle size={16} className="text-rose-400" />
            ) : data?.overallStatus === 'WARN' ? (
              <AlertTriangle size={16} className="text-amber-400" />
            ) : (
              <CheckCircle2 size={16} className="text-emerald-400" />
            )}
            {data?.overallStatus === 'FAIL' && (
              <span className="absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full bg-rose-400 animate-ping" />
            )}
          </span>

          <span className="grid grid-cols-[0fr] group-hover/health:grid-cols-[1fr] group-focus-visible/health:grid-cols-[1fr] opacity-0 group-hover/health:opacity-100 group-focus-visible/health:opacity-100 ml-0 group-hover/health:ml-2 group-focus-visible/health:ml-2 transition-[grid-template-columns,opacity,margin] duration-300 ease-[cubic-bezier(0.34,1.56,0.64,1)]">
            <span className="overflow-hidden whitespace-nowrap">
              Config Health:{' '}
              <strong className="font-mono tabular-nums">
                {data ? `${data.passedCount}/${data.totalCount}` : 'Checking...'}
              </strong>
            </span>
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
