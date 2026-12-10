"use client";

import React, { useCallback, useId, useMemo, useSyncExternalStore } from "react";
import Select, { Props as SelectProps, StylesConfig, GroupBase, mergeStyles } from "react-select";
import { FALLBACK_AI_MODELS, formatAiModelOption } from "@/lib/aiModels";

const noopSubscribe = () => () => {};
const getBody = () => document.body;
const getNull = () => null;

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

export const LLM_MODEL_OPTIONS: DarkSelectOption<string>[] =
  FALLBACK_AI_MODELS.map(formatAiModelOption);

function formatOptionWithDescription(option: DarkSelectOption, meta: { context: "menu" | "value" }) {
  if (meta.context !== "menu") {
    if (!option.isFree) return option.label;
    return (
      <span className="inline-flex items-center gap-1.5 min-w-0">
        <span className="truncate">{option.label}</span>
        <span className="shrink-0 px-1.5 py-0.5 rounded text-[9px] font-mono font-semibold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
          FREE
        </span>
      </span>
    );
  }

  return (
    <div className="flex flex-col gap-0.5 py-0.5 w-full min-w-0">
      <div className="flex items-center justify-between gap-2 min-w-0">
        <span className="truncate">{option.label}</span>
        {option.isFree ? (
          <span className="shrink-0 px-1.5 py-0.5 rounded text-[9px] font-mono font-semibold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
            FREE · $0
          </span>
        ) : option.pricing ? (
          <span className="shrink-0 text-[10px] font-mono opacity-60">
            {option.pricing}
          </span>
        ) : null}
      </div>
      {option.description && (
        <span className="text-[10px] font-normal leading-snug opacity-70">{option.description}</span>
      )}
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
  // cover it; useSyncExternalStore reads document.body after hydration without an extra mount setState render.
  const portalTarget = useSyncExternalStore(noopSubscribe, getBody, getNull);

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

  // Memoize Emotion style config so re-renders (typing, queue reordering) don't regenerate CSS rulesets.
  const customStyles = useMemo<StylesConfig<Option, IsMulti>>(() => ({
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
      transition: "border-color 0.15s ease, box-shadow 0.15s ease",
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
    option: (base, state) => {
      const isFree = Boolean((state.data as DarkSelectOption | undefined)?.isFree);
      return {
        ...base,
        backgroundColor: state.isSelected
          ? state.isDisabled
            ? "rgba(255, 255, 255, 0.04)"
            : isFree
              ? "rgba(16, 185, 129, 0.16)"
              : "rgba(255, 255, 255, 0.1)"
          : state.isFocused
            ? isFree
              ? "rgba(16, 185, 129, 0.12)"
              : "rgba(255, 255, 255, 0.05)"
            : isFree
              ? "rgba(16, 185, 129, 0.05)"
              : "transparent",
        color: state.isDisabled
          ? "#64748b"
          : state.isSelected
            ? "#ffffff"
            : isFree
              ? "#a7f3d0"
              : state.isFocused
                ? "#f8fafc"
                : "#cbd5e1",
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
      };
    },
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
  }), [compact]);

  const mergedStyles = useMemo(
    () => (styles ? mergeStyles(customStyles, styles) : customStyles),
    [customStyles, styles]
  );

  const closeMenuOnScroll = useCallback(
    (e: Event) => !(e.target instanceof Element && e.target.closest(".dark-select__menu-list")),
    []
  );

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
      styles={mergedStyles}
      isSearchable={isSearchable}
      className={`dark-select-container ${className}`}
      classNamePrefix="dark-select"
      placeholder={placeholder}
      menuPlacement="auto"
      menuPortalTarget={portalTarget}
      menuPosition="fixed"
      // A fixed menu would float away from its field when the page scrolls; close it instead (but not
      // when the user scrolls the option list itself)
      closeMenuOnScroll={closeMenuOnScroll}
      formatOptionLabel={formatOptionWithDescription as any}
      {...props}
    />
  );
}

export default DarkSelect;
