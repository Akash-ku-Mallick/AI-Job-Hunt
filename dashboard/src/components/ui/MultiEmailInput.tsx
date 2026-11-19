"use client";

import React, { useState, useRef, KeyboardEvent, ClipboardEvent } from "react";
import { X, Plus, Mail } from "lucide-react";

export function parseEmailList(input: unknown): string[] {
  if (!input) return [];
  if (Array.isArray(input)) {
    return Array.from(new Set(input.flatMap(parseEmailList)));
  }
  if (typeof input === "string") {
    // Match standard email formats or angle bracket formats
    const matches = input.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g);
    if (matches && matches.length > 0) {
      return Array.from(new Set(matches.map((m) => m.toLowerCase().trim())));
    }
    return input
      .split(/[\r\n,;]+/)
      .map((e) => e.trim().toLowerCase())
      .filter((e) => e.length > 0 && e.includes("@"));
  }
  return [];
}

export interface SuggestedContact {
  label: string;
  email: string;
}

export interface MultiEmailInputProps {
  label: string;
  emails: string[];
  onChange: (emails: string[]) => void;
  placeholder?: string;
  optional?: boolean;
  disabled?: boolean;
  suggestedContacts?: SuggestedContact[];
}

export default function MultiEmailInput({
  label,
  emails,
  onChange,
  placeholder = "Add email...",
  optional = false,
  disabled = false,
  suggestedContacts = [],
}: MultiEmailInputProps) {
  const [inputValue, setInputValue] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  const addEmails = (toAdd: string[]) => {
    const clean = toAdd
      .map((e) => e.trim().toLowerCase())
      .filter((e) => e.length > 0 && e.includes("@"));
    if (clean.length === 0) return;
    const merged = Array.from(new Set([...emails.map((e) => e.toLowerCase()), ...clean]));
    onChange(merged);
  };

  const removeEmail = (indexToRemove: number) => {
    if (disabled) return;
    onChange(emails.filter((_, idx) => idx !== indexToRemove));
  };

  const commitPending = () => {
    const trimmed = inputValue.trim();
    if (trimmed) {
      const extracted = parseEmailList(trimmed);
      if (extracted.length > 0) {
        addEmails(extracted);
      } else if (trimmed.includes("@")) {
        addEmails([trimmed.toLowerCase()]);
      }
      setInputValue("");
    }
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    if (val.includes(",") || val.includes(";") || val.includes("\n")) {
      const extracted = parseEmailList(val);
      if (extracted.length > 0) {
        addEmails(extracted);
        setInputValue("");
        return;
      }
    }
    setInputValue(val);
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter" || e.key === "Tab" || e.key === "," || e.key === ";") {
      if (inputValue.trim()) {
        e.preventDefault();
        commitPending();
      }
    } else if (e.key === "Backspace" && !inputValue && emails.length > 0) {
      e.preventDefault();
      removeEmail(emails.length - 1);
    }
  };

  const handlePaste = (e: ClipboardEvent<HTMLInputElement>) => {
    const paste = e.clipboardData.getData("text");
    if (!paste) return;
    const extracted = parseEmailList(paste);
    if (extracted.length > 0) {
      e.preventDefault();
      addEmails(extracted);
      setInputValue("");
    }
  };

  // Filter suggestions to only those not already in emails
  const availableSuggestions = suggestedContacts.filter(
    (s) => s.email && !emails.some((e) => e.toLowerCase() === s.email.toLowerCase())
  );

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between">
        <label className="text-xs font-medium text-slate-300 flex items-center gap-1.5">
          {label} {optional && <span className="text-slate-500 font-normal">(optional)</span>}
        </label>
        {emails.length > 0 && (
          <div className="flex items-center gap-1.5">
            <span className="text-[10px] font-mono text-slate-400 bg-white/[0.04] px-1.5 py-0.5 rounded border border-white/[0.06]">
              {emails.length} {emails.length === 1 ? "email" : "emails"}
            </span>
            {!disabled && emails.length > 1 && (
              <button
                type="button"
                onClick={() => onChange([])}
                className="text-[10px] text-slate-500 hover:text-slate-300 transition-colors"
                title="Clear all"
              >
                Clear
              </button>
            )}
          </div>
        )}
      </div>

      <div
        onClick={() => inputRef.current?.focus()}
        className={`w-full min-h-[38px] bg-black/30 border border-white/[0.08] hover:border-white/[0.14] focus-within:border-white/20 focus-within:ring-1 focus-within:ring-white/20 rounded-lg px-2.5 py-1.5 flex flex-wrap items-center gap-1.5 transition-colors cursor-text ${
          disabled ? "opacity-50 pointer-events-none" : ""
        }`}
      >
        {emails.map((email, idx) => (
          <span
            key={`${email}-${idx}`}
            className="inline-flex items-center gap-1 pl-2 pr-1 py-0.5 rounded-md bg-white/[0.08] border border-white/[0.14] text-[11px] font-mono text-slate-200 group max-w-full"
            title={email}
          >
            <Mail size={10} className="text-slate-400 shrink-0" />
            <span className="truncate max-w-[180px]">{email}</span>
            {!disabled && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  removeEmail(idx);
                }}
                className="p-0.5 rounded hover:bg-white/[0.1] text-slate-400 hover:text-white transition-colors"
                aria-label={`Remove ${email}`}
              >
                <X size={11} />
              </button>
            )}
          </span>
        ))}

        <input
          ref={inputRef}
          type="text"
          value={inputValue}
          disabled={disabled}
          onChange={handleInputChange}
          onKeyDown={handleKeyDown}
          onPaste={handlePaste}
          onBlur={commitPending}
          placeholder={emails.length === 0 ? placeholder : "Add more..."}
          className="flex-1 min-w-[130px] bg-transparent text-xs font-mono text-white placeholder-slate-500 outline-none"
        />
      </div>

      {!disabled && availableSuggestions.length > 0 && (
        <div className="flex flex-wrap items-center gap-1 pt-0.5">
          <span className="text-[10px] text-slate-500">Quick add:</span>
          {availableSuggestions.slice(0, 3).map((s) => (
            <button
              key={s.email}
              type="button"
              onClick={() => addEmails([s.email])}
              className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-white/[0.03] hover:bg-white/[0.08] border border-white/[0.06] text-slate-400 hover:text-slate-200 transition-colors flex items-center gap-1"
              title={`Add ${s.email}`}
            >
              <Plus size={10} />
              <span className="truncate max-w-[120px]">{s.label || s.email}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
