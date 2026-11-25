"use client";

import React, { useEffect, useId, useMemo, useState } from "react";
import Select, { Props as SelectProps, StylesConfig, GroupBase, mergeStyles } from "react-select";

export interface DarkSelectOption<T = string | number> {
  value: T;
  label: string;
  badgeColor?: string;
  [key: string]: any;
}

export interface DarkSelectProps<
  Option = DarkSelectOption,
  IsMulti extends boolean = false,
  Group extends GroupBase<Option> = GroupBase<Option>
> extends Omit<SelectProps<Option, IsMulti, Group>, "value" | "onChange"> {
  options: Option[];
  value?: any;
  onChange?: (value: any, actionMeta?: any) => void;
  accentColor?: "indigo" | "cyan" | "emerald" | "amber" | "blue" | "rose";
  compact?: boolean;
}

// Descriptions reflect the current Groq key: gpt-oss-120b, gpt-oss-20b and qwen3.8-27b each allow
// ~8K tokens/min. When the chosen model is rate limited, the backend rotates to the other two.
export const LLM_MODEL_OPTIONS: DarkSelectOption<string>[] = [
  {
    value: "openai/gpt-oss-120b",
    label: "OpenAI GPT-OSS 120B (Groq) - Best judgement",
    description: "Most careful scoring. Uses the most tokens per job, so it hits the 8K tokens/min limit soonest on big scrapes.",
  },
  {
    value: "openai/gpt-oss-20b",
    label: "OpenAI GPT-OSS 20B (Groq) - Fast",
    description: "Lighter and quicker; scored within ~5 points of 120B in testing. Good choice for large scrapes.",
  },
  {
    value: "qwen/qwen3.8-27b",
    label: "Qwen 3.8 27B (Groq) - Fast, concise",
    description: "Short answers and low token use. Scoring style differs slightly from GPT-OSS.",
  },
  {
    value: "llama-3.1-8b-instant",
    label: "Llama 3.1 8B (Groq) - Unavailable",
    description: "Not available on this Groq key; requests silently run on GPT-OSS 120B instead.",
    isDisabled: true,
  },
  {
    value: "llama-3.3-70b-versatile",
    label: "Llama 3.3 70B (Groq) - Unavailable",
    description: "Not available on this Groq key; requests silently run on GPT-OSS 120B instead.",
    isDisabled: true,
  },
  {
    value: "llama3.2",
    label: "Llama 3.2 (Local Ollama)",
    description: "Runs on your machine via Ollama, and only when no Groq key is set. With a Groq key it runs on GPT-OSS 120B.",
  },
];

function formatOptionWithDescription(option: DarkSelectOption, meta: { context: "menu" | "value" }) {
  if (meta.context !== "menu" || !option.description) return option.label;
  return (
    <div className="flex flex-col gap-0.5 py-0.5">
      <span>{option.label}</span>
      <span className="text-[10px] font-normal leading-snug opacity-70">{option.description}</span>
    </div>
  );
}

export function DarkSelect<
  Option extends DarkSelectOption = DarkSelectOption,
  IsMulti extends boolean = false
>({
  options,
  value,
  onChange,
  accentColor = "indigo",
  compact = false,
  isSearchable = false,
  className = "",
  placeholder = "Select...",
  styles,
  ...props
}: DarkSelectProps<Option, IsMulti>) {
  const generatedId = useId();
  // The menu is portaled to <body> so cards with overflow-hidden and the sticky PageHeader never clip or
  // cover it; document only exists after mount, so the portal target is set then (no hydration mismatch).
  const [portalTarget, setPortalTarget] = useState<HTMLElement | null>(null);
  useEffect(() => setPortalTarget(document.body), []);

  // Resolve accent colors
  const accentBorder = {
    indigo: "#6366f1",
    cyan: "#06b6d4",
    emerald: "#10b981",
    amber: "#f59e0b",
    blue: "#3b82f6",
    rose: "#f43f5e",
  }[accentColor];

  const accentFocusBg = {
    indigo: "rgba(99, 102, 241, 0.15)",
    cyan: "rgba(6, 182, 212, 0.15)",
    emerald: "rgba(16, 185, 129, 0.15)",
    amber: "rgba(245, 158, 11, 0.15)",
    blue: "rgba(59, 130, 246, 0.15)",
    rose: "rgba(244, 63, 94, 0.15)",
  }[accentColor];

  const accentSelectedBg = {
    indigo: "#4f46e5",
    cyan: "#0891b2",
    emerald: "#059669",
    amber: "#d97706",
    blue: "#2563eb",
    rose: "#e11d48",
  }[accentColor];

  // Resolve matching value object if a primitive (string | number) is passed
  const selectedValue = useMemo(() => {
    if (value === undefined || value === null) return null;
    if (props.isMulti && Array.isArray(value)) {
      return options.filter((opt) =>
        value.some((v) => (typeof v === "object" && v !== null ? v.value === opt.value : v === opt.value))
      );
    }
    if (typeof value === "object" && value !== null && "value" in value) {
      return value;
    }
    return options.find((opt) => opt.value === value) || { value, label: String(value) };
  }, [value, options, props.isMulti]);

  const customStyles: StylesConfig<Option, IsMulti> = {
    control: (base, state) => ({
      ...base,
      backgroundColor: "rgba(0, 0, 0, 0.3)",
      borderColor: state.isFocused ? "rgba(255, 255, 255, 0.2)" : "rgba(255, 255, 255, 0.08)",
      borderRadius: "0.5rem", // rounded-lg
      padding: compact ? "0px 2px" : "1px 4px",
      minHeight: compact ? "32px" : "36px",
      boxShadow: state.isFocused ? "0 0 0 1px rgba(255, 255, 255, 0.15)" : "none",
      "&:hover": {
        borderColor: state.isFocused ? "rgba(255, 255, 255, 0.2)" : "rgba(255, 255, 255, 0.14)",
      },
      fontSize: "0.75rem", // text-xs
      cursor: "pointer",
      transition: "all 0.15s ease",
    }),
    menu: (base) => ({
      ...base,
      backgroundColor: "#141720", // surface
      border: "1px solid rgba(255, 255, 255, 0.08)",
      borderRadius: "0.5rem",
      overflow: "hidden",
      zIndex: 60,
      boxShadow: "0 10px 25px -5px rgba(0, 0, 0, 0.6), 0 8px 10px -6px rgba(0, 0, 0, 0.5)",
      padding: "4px",
    }),
    menuPortal: (base) => ({ ...base, zIndex: 9999 }),
    noOptionsMessage: (base) => ({ ...base, color: "#64748b", fontSize: "0.75rem" }),
    menuList: (base) => ({
      ...base,
      padding: 0,
      maxHeight: "240px",
      "::-webkit-scrollbar": {
        width: "6px",
      },
      "::-webkit-scrollbar-thumb": {
        backgroundColor: "rgba(255, 255, 255, 0.1)",
        borderRadius: "3px",
      },
    }),
    option: (base, state) => ({
      ...base,
      backgroundColor: state.isSelected
        ? state.isDisabled ? "rgba(255, 255, 255, 0.04)" : "rgba(255, 255, 255, 0.1)"
        : state.isFocused
        ? "rgba(255, 255, 255, 0.05)"
        : "transparent",
      color: state.isDisabled ? "#64748b" : state.isSelected ? "#ffffff" : state.isFocused ? "#f8fafc" : "#cbd5e1",
      fontSize: "0.75rem",
      fontWeight: state.isSelected ? 600 : 400,
      cursor: state.isDisabled ? "not-allowed" : "pointer",
      padding: "6px 10px",
      borderRadius: "0.375rem",
      margin: "1px 0",
      transition: "background-color 0.1s ease",
      display: "flex",
      alignItems: "center",
      justifyContent: "space-between",
    }),
    singleValue: (base) => ({
      ...base,
      color: "#f1f5f9", // slate-100
      fontWeight: 500,
      fontSize: "0.75rem",
    }),
    input: (base) => ({
      ...base,
      color: "#f8fafc",
      fontSize: "0.75rem",
    }),
    placeholder: (base) => ({
      ...base,
      color: "#64748b", // slate-500
      fontSize: "0.75rem",
    }),
    indicatorSeparator: (base) => ({
      ...base,
      backgroundColor: "rgba(255, 255, 255, 0.06)",
      margin: "5px 0",
    }),
    dropdownIndicator: (base, state) => ({
      ...base,
      color: state.isFocused ? "#94a3b8" : "#64748b",
      padding: "4px",
      "&:hover": {
        color: "#cbd5e1",
      },
      transition: "color 0.15s ease",
    }),
    clearIndicator: (base) => ({
      ...base,
      color: "#64748b",
      padding: "4px",
      "&:hover": {
        color: "#f87171",
      },
    }),
    multiValue: (base) => ({
      ...base,
      backgroundColor: "rgba(255, 255, 255, 0.06)",
      borderRadius: "0.375rem",
      border: "1px solid rgba(255, 255, 255, 0.08)",
    }),
    multiValueLabel: (base) => ({
      ...base,
      color: "#e2e8f0",
      fontSize: "0.7rem",
      padding: "2px 6px",
    }),
    multiValueRemove: (base) => ({
      ...base,
      color: "#94a3b8",
      "&:hover": {
        backgroundColor: "rgba(239, 68, 68, 0.2)",
        color: "#f87171",
      },
    }),
  };

  const handleChange = (selected: any, actionMeta: any) => {
    if (!onChange) return;
    if (props.isMulti) {
      const values = Array.isArray(selected) ? selected.map((item: any) => item.value) : [];
      onChange(values, actionMeta);
    } else {
      const val = selected && typeof selected === "object" && "value" in selected ? selected.value : selected;
      onChange(val, actionMeta);
    }
  };

  return (
    <Select
      instanceId={props.instanceId || generatedId}
      options={options}
      value={selectedValue as any}
      onChange={handleChange as any}
      // Caller styles are layered on top of the dark theme instead of replacing it
      styles={styles ? mergeStyles(customStyles, styles) : customStyles}
      isSearchable={isSearchable}
      className={`dark-select-container ${className}`}
      classNamePrefix="dark-select"
      placeholder={placeholder}
      menuPlacement="auto"
      menuPortalTarget={portalTarget}
      menuPosition="fixed"
      // A fixed menu would float away from its field when the page scrolls; close it instead (but not
      // when the user scrolls the option list itself)
      closeMenuOnScroll={(e) => !(e.target instanceof Element && e.target.closest(".dark-select__menu-list"))}
      formatOptionLabel={formatOptionWithDescription as any}
      {...props}
    />
  );
}

export default DarkSelect;
