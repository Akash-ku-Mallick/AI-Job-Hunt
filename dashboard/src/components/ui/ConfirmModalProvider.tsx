"use client";

import React, { createContext, useContext, useState, useCallback, useEffect } from "react";
import { AlertTriangle, AlertCircle, HelpCircle, X, ShieldAlert } from "lucide-react";

export interface ConfirmOptions {
  title: string;
  description: React.ReactNode;
  confirmText?: string;
  cancelText?: string;
  variant?: "danger" | "warning" | "info";
  entityName?: string;
}

type ConfirmFunction = (options: ConfirmOptions) => Promise<boolean>;

const ConfirmContext = createContext<ConfirmFunction | undefined>(undefined);

export function ConfirmModalProvider({ children }: { children: React.ReactNode }) {
  const [dialogState, setDialogState] = useState<{
    isOpen: boolean;
    options: ConfirmOptions;
    resolve: (value: boolean) => void;
  } | null>(null);

  const confirm = useCallback<ConfirmFunction>((options) => {
    return new Promise<boolean>((resolve) => {
      setDialogState({
        isOpen: true,
        options,
        resolve,
      });
    });
  }, []);

  const handleConfirm = () => {
    if (dialogState) {
      dialogState.resolve(true);
      setDialogState(null);
    }
  };

  const handleCancel = () => {
    if (dialogState) {
      dialogState.resolve(false);
      setDialogState(null);
    }
  };

  // Keyboard navigation: Escape cancels, Enter confirms
  useEffect(() => {
    if (!dialogState?.isOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        handleCancel();
      } else if (e.key === "Enter" && !e.shiftKey) {
        // Prevent accidental triggers if inside textarea
        if ((e.target as HTMLElement).tagName !== "TEXTAREA") {
          e.preventDefault();
          handleConfirm();
        }
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [dialogState]);

  const variant = dialogState?.options.variant || "danger";
  const confirmText = dialogState?.options.confirmText || (variant === "danger" ? "Delete" : "Confirm");
  const cancelText = dialogState?.options.cancelText || "Cancel";

  const getVariantStyles = () => {
    switch (variant) {
      case "warning":
        return {
          icon: <AlertCircle className="w-5 h-5 text-amber-400" />,
          iconBg: "bg-amber-500/10 border-amber-500/20",
          btnClass: "bg-amber-600 hover:bg-amber-500 text-white shadow-amber-950/40",
        };
      case "info":
        return {
          icon: <HelpCircle className="w-5 h-5 text-blue-400" />,
          iconBg: "bg-blue-500/10 border-blue-500/20",
          btnClass: "bg-blue-600 hover:bg-blue-500 text-white shadow-blue-950/40",
        };
      case "danger":
      default:
        return {
          icon: <AlertTriangle className="w-5 h-5 text-rose-400" />,
          iconBg: "bg-rose-500/10 border-rose-500/20",
          btnClass: "bg-rose-600 hover:bg-rose-500 text-white shadow-rose-950/40",
        };
    }
  };

  const currentStyles = getVariantStyles();

  return (
    <ConfirmContext.Provider value={confirm}>
      {children}

      {/* Standardized Modal Dialog Overlay */}
      {dialogState?.isOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-150"
          onClick={handleCancel}
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-dialog-title"
        >
          <div
            className="w-full max-w-md bg-[#141720] border border-white/[0.08] rounded-2xl p-5 sm:p-6 shadow-2xl space-y-4 animate-in zoom-in-95 duration-150"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="flex items-start gap-3.5">
              <div
                className={`w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0 border ${currentStyles.iconBg}`}
              >
                {currentStyles.icon}
              </div>

              <div className="flex-1 min-w-0 pr-2">
                <h3
                  id="confirm-dialog-title"
                  className="text-base font-semibold text-slate-100 tracking-tight"
                >
                  {dialogState.options.title}
                </h3>
                {dialogState.options.entityName && (
                  <div className="mt-1">
                    <span className="inline-block px-2 py-0.5 rounded text-xs font-mono font-medium bg-[#0d0f15] text-slate-300 border border-white/[0.06] truncate max-w-full">
                      {dialogState.options.entityName}
                    </span>
                  </div>
                )}
              </div>

              <button
                onClick={handleCancel}
                className="p-1.5 -mr-1 -mt-1 text-slate-400 hover:text-slate-200 rounded-lg hover:bg-white/[0.05] transition-colors"
                aria-label="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Description Body */}
            <div className="text-xs text-slate-300 leading-relaxed pl-[52px]">
              {typeof dialogState.options.description === "string" ? (
                <p>{dialogState.options.description}</p>
              ) : (
                dialogState.options.description
              )}
            </div>

            {/* Action Buttons */}
            <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-white/[0.06]">
              <button
                type="button"
                onClick={handleCancel}
                className="px-3.5 py-2 rounded-lg text-xs font-medium text-slate-300 hover:text-slate-100 bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] transition-colors"
              >
                {cancelText}
              </button>
              <button
                type="button"
                onClick={handleConfirm}
                autoFocus
                className={`px-4 py-2 rounded-lg text-xs font-medium shadow-md transition-all active:scale-95 ${currentStyles.btnClass}`}
              >
                {confirmText}
              </button>
            </div>
          </div>
        </div>
      )}
    </ConfirmContext.Provider>
  );
}

export function useConfirm() {
  const context = useContext(ConfirmContext);
  if (!context) {
    throw new Error("useConfirm must be used within a ConfirmModalProvider");
  }
  return context;
}
