"use client";

import { useMemo } from "react";
import {
  AiModelInfo,
  FALLBACK_AI_MODELS,
  PROVIDER_LABELS,
  formatAiModelOption,
} from "@/lib/aiModels";
import { useGetAiModelsQuery } from "@/lib/store/api/systemApi";
import DarkSelect, { DarkSelectOption } from "./DarkSelect";

export function useAiModelCatalog() {
  const { data } = useGetAiModelsQuery();

  const models = useMemo<AiModelInfo[]>(() => {
    const raw = data?.models && data.models.length > 0 ? data.models : FALLBACK_AI_MODELS;
    return raw.filter((m) => m.available !== false);
  }, [data]);

  const options = useMemo<DarkSelectOption<string>[]>(
    () => models.map(formatAiModelOption),
    [models]
  );

  const byId = useMemo(() => {
    const map = new Map<string, AiModelInfo>();
    for (const m of models) map.set(m.id, m);
    return map;
  }, [models]);

  return {
    models,
    options,
    byId,
    defaultModel: data?.defaultModel || "openai/gpt-oss-120b",
    providers: data?.providers,
  };
}

export interface AiModelSelectProps {
  value?: string;
  onChange?: (value: string) => void;
  accentColor?: "indigo" | "cyan" | "emerald" | "amber" | "blue" | "rose";
  instanceId?: string;
  readOnly?: boolean;
  showDescription?: boolean;
  compact?: boolean;
  placeholder?: string;
}

export function AiModelSelect({
  value,
  onChange,
  accentColor = "indigo",
  instanceId,
  readOnly = false,
  showDescription = false,
  compact = false,
  placeholder = "Select AI model...",
}: AiModelSelectProps) {
  const { options, byId, defaultModel } = useAiModelCatalog();
  const activeId = value || defaultModel;
  const selectedInfo = byId.get(activeId);

  return (
    <div className="space-y-1.5">
      {readOnly ? (
        <div className="flex items-center justify-between gap-2 text-xs font-medium text-[#eef0f5] bg-[#0d1018] px-3 py-2 rounded-lg border border-white/[0.07]">
          <span className="truncate font-mono">
            {selectedInfo
              ? `${selectedInfo.name} (${PROVIDER_LABELS[selectedInfo.provider]})`
              : activeId}
          </span>
          {selectedInfo?.pricing && (
            <span className="shrink-0 text-[10px] font-mono text-[#7a8296]">
              {selectedInfo.pricing}
            </span>
          )}
        </div>
      ) : (
        <DarkSelect
          instanceId={instanceId}
          options={options}
          value={activeId}
          onChange={(val) => onChange?.(String(val ?? defaultModel))}
          accentColor={accentColor}
          compact={compact}
          isSearchable
          placeholder={placeholder}
        />
      )}

      {showDescription && (
        <span className="text-[11px] leading-snug block text-[#7a8296]">
          {selectedInfo?.description ||
            "Routes via configured Groq, OpenRouter, or local Ollama engines."}
        </span>
      )}
    </div>
  );
}

export default AiModelSelect;
