"use client";

import React, { useEffect } from "react";
import { AlertTriangle, AlertCircle, HelpCircle, X } from "lucide-react";

export interface ConfirmDialogProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  description: React.ReactNode;
  confirmText?: string;
  cancelText?: string;
  variant?: "danger" | "warning" | "info";
  entityName?: string;
  isLoading?: boolean;
}

export function ConfirmDialog({
  isOpen,
  onClose,
  onConfirm,
  title,
  description,
  confirmText = "Confirm",
  cancelText = "Cancel",
  variant = "danger",
  entityName,
  isLoading = false,
}: ConfirmDialogProps) {
  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !isLoading) {
        e.preventDefault();
        onClose();
      } else if (e.key === "Enter" && !e.shiftKey && !isLoading) {
        if ((e.target as HTMLElement).tagName !== "TEXTAREA") {
          e.preventDefault();
          onConfirm();
        }
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, isLoading, onClose, onConfirm]);

  if (!isOpen) return null;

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
    <div
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-150"
      onClick={isLoading ? undefined : onClose}
      role="dialog"
      aria-modal="true"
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
            <h3 className="text-base font-semibold text-slate-100 tracking-tight">
              {title}
            </h3>
            {entityName && (
              <div className="mt-1">
                <span className="inline-block px-2 py-0.5 rounded text-xs font-mono font-medium bg-[#0d0f15] text-slate-300 border border-white/[0.06] truncate max-w-full">
                  {entityName}
                </span>
              </div>
            )}
          </div>

          <button
            onClick={onClose}
            disabled={isLoading}
            className="p-1.5 -mr-1 -mt-1 text-slate-400 hover:text-slate-200 rounded-lg hover:bg-white/[0.05] transition-colors disabled:opacity-50"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Description Body */}
        <div className="text-xs text-slate-300 leading-relaxed pl-[52px]">
          {typeof description === "string" ? <p>{description}</p> : description}
        </div>

        {/* Action Buttons */}
        <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-white/[0.06]">
          <button
            type="button"
            onClick={onClose}
            disabled={isLoading}
            className="px-3.5 py-2 rounded-lg text-xs font-medium text-slate-300 hover:text-slate-100 bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] transition-colors disabled:opacity-50"
          >
            {cancelText}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={isLoading}
            className={`px-4 py-2 rounded-lg text-xs font-medium shadow-md transition-all active:scale-95 disabled:opacity-50 ${currentStyles.btnClass}`}
          >
            {isLoading ? "Processing..." : confirmText}
          </button>
        </div>
      </div>
    </div>
  );
}
