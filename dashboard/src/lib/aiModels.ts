import type { DarkSelectOption } from '@/components/ui/DarkSelect';

export type AiModelProvider = 'groq' | 'openrouter' | 'ollama';

export interface AiModelInfo {
  id: string;
  name: string;
  provider: AiModelProvider;
  badge?: string;
  contextWindow?: number;
  latencyMs?: number | null;
  throughputTps?: number | null;
  pricing?: string;
  inputCostPer1M?: number | null;
  outputCostPer1M?: number | null;
  recommended?: boolean;
  available: boolean;
  sortOrder?: number;
  description: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface AiModelsCatalogResponse {
  defaultModel: string;
  defaultOpenRouterModel: string;
  rotationPools: {
    groq: string[];
    openrouter: string[];
  };
  providers: {
    groq: boolean;
    openrouter: boolean;
    ollama: boolean;
  };
  models: AiModelInfo[];
  dbConnected: boolean;
}

export const PROVIDER_LABELS: Record<AiModelProvider, string> = {
  groq: 'Groq',
  openrouter: 'OpenRouter',
  ollama: 'Local Ollama',
};

/** Default seed + instant client fallback before `/api/system/ai-models` finishes loading. */
export const DEFAULT_AI_MODELS: AiModelInfo[] = [
  { id: 'openai/gpt-oss-120b', name: 'OpenAI GPT-OSS 120B', provider: 'groq', badge: '500 t/s', contextWindow: 131072, latencyMs: null, throughputTps: 500, pricing: '$0.33 / $0.71', inputCostPer1M: 0.33, outputCostPer1M: 0.71, recommended: true, available: true, sortOrder: 1, description: '131k context, ~500 t/s, $0.33/$0.71 per 1M (250K TPM / 1K RPM). Flagship open-weight Groq model.' },
  { id: 'openai/gpt-oss-20b', name: 'OpenAI GPT-OSS 20B', provider: 'groq', badge: '1000 t/s', contextWindow: 131072, latencyMs: null, throughputTps: 1000, pricing: '$0.17 / $0.36', inputCostPer1M: 0.17, outputCostPer1M: 0.36, recommended: true, available: true, sortOrder: 2, description: '131k context, ~1000 t/s, $0.17/$0.36 per 1M (250K TPM). Ultra-fast Groq reasoning model.' },
  { id: 'openai/gpt-oss-safeguard-20b', name: 'Safety GPT OSS 20B', provider: 'groq', badge: '1000 t/s · Preview', contextWindow: 131072, latencyMs: null, throughputTps: 1000, pricing: '$0.17 / $0.36', inputCostPer1M: 0.17, outputCostPer1M: 0.36, recommended: false, available: true, sortOrder: 3, description: '131k context, ~1000 t/s, $0.17/$0.36 per 1M (150K TPM). Safety-tuned GPT OSS 20B preview.' },
  { id: 'qwen/qwen3.8-27b', name: 'Qwen 3.8 27B', provider: 'groq', badge: '450 t/s · Preview', contextWindow: 131072, latencyMs: null, throughputTps: 450, pricing: '$0.80 / $4.00', inputCostPer1M: 0.8, outputCostPer1M: 4.0, recommended: false, available: true, sortOrder: 4, description: '131k context, ~450 t/s, $0.80/$4.00 per 1M (250K TPM). Concise structured outputs via Groq.' },
  { id: 'llama-3.3-70b-versatile', name: 'Llama 3.3 70B Versatile', provider: 'groq', badge: '280 t/s · Enterprise', contextWindow: 131072, latencyMs: null, throughputTps: 280, pricing: 'Enterprise', inputCostPer1M: null, outputCostPer1M: null, recommended: false, available: true, sortOrder: 5, description: '131k context (32k max output), ~280 t/s. Groq Enterprise production model.' },
  { id: 'llama-3.1-8b-instant', name: 'Llama 3.1 8B Instant', provider: 'groq', badge: '560 t/s · Enterprise', contextWindow: 131072, latencyMs: null, throughputTps: 560, pricing: 'Enterprise', inputCostPer1M: null, outputCostPer1M: null, recommended: false, available: true, sortOrder: 6, description: '131k context, ~560 t/s. Groq Enterprise high-speed 8B model.' },
  { id: 'meta-models/muse-spark-open', name: 'Muse Spark Open', provider: 'groq', badge: '350 t/s · Enterprise', contextWindow: 131072, latencyMs: null, throughputTps: 350, pricing: 'Enterprise', inputCostPer1M: null, outputCostPer1M: null, recommended: false, available: true, sortOrder: 7, description: '131k context, ~350 t/s. Meta Muse Spark preview model on Groq Enterprise.' },
  { id: 'minimaxai/minimax-m2.7', name: 'MiniMax M2.7', provider: 'groq', badge: '260 t/s · Enterprise', contextWindow: 196608, latencyMs: null, throughputTps: 260, pricing: 'Enterprise', inputCostPer1M: null, outputCostPer1M: null, recommended: false, available: true, sortOrder: 8, description: '196k context (131k max output), ~260 t/s. MiniMax M2.7 preview on Groq Enterprise.' },
  { id: 'openai/gpt-4o-mini', name: 'OpenAI GPT-4o-mini', provider: 'openrouter', badge: 'Balanced JSON', contextWindow: 128000, latencyMs: 509, throughputTps: 62, pricing: '$0.15 / $0.60', inputCostPer1M: 0.15, outputCostPer1M: 0.6, recommended: true, available: true, sortOrder: 9, description: '128k context, ~509ms / 62 t/s, $0.15/$0.60 per 1M. Reliable strict JSON output.' },
  { id: 'meta-llama/llama-3.3-70b-instruct', name: 'Meta Llama 3.3 70B Instruct', provider: 'openrouter', badge: 'Smart Value', contextWindow: 131072, latencyMs: 554, throughputTps: 16, pricing: '$0.10 / $0.32', inputCostPer1M: 0.1, outputCostPer1M: 0.32, recommended: true, available: true, sortOrder: 10, description: '131k context, ~554ms, $0.10/$0.32 per 1M. High-quality matching and outreach drafting.' },
  { id: 'amazon/nova-micro-v1', name: 'Amazon Nova Micro 1.0', provider: 'openrouter', badge: 'Ultra Fast', contextWindow: 128000, latencyMs: 374, throughputTps: 172, pricing: '$0.035 / $0.14', inputCostPer1M: 0.035, outputCostPer1M: 0.14, recommended: true, available: true, sortOrder: 11, description: '128k context, ~374ms / 172 t/s, $0.035/$0.14 per 1M. Ideal for fast high-volume scoring.' },
  { id: 'amazon/nova-lite-v1', name: 'Amazon Nova Lite 1.0', provider: 'openrouter', badge: '300k Context', contextWindow: 300000, latencyMs: 759, throughputTps: 37, pricing: '$0.06 / $0.24', inputCostPer1M: 0.06, outputCostPer1M: 0.24, recommended: false, available: true, sortOrder: 12, description: '300k context, ~759ms / 37 t/s, $0.06/$0.24 per 1M. Handles extra-long JDs cleanly.' },
  { id: 'amazon/nova-pro-v1', name: 'Amazon Nova Pro 1.0', provider: 'openrouter', badge: '300k Pro', contextWindow: 300000, latencyMs: 597, throughputTps: 77, pricing: '$0.80 / $3.20', inputCostPer1M: 0.8, outputCostPer1M: 3.2, recommended: false, available: true, sortOrder: 13, description: '300k context, ~597ms / 77 t/s, $0.80/$3.20 per 1M. Deep reasoning across large documents.' },
  { id: 'qwen/qwen-2.5-72b-instruct', name: 'Qwen 2.5 72B Instruct', provider: 'openrouter', badge: '72B Fast', contextWindow: 32768, latencyMs: 331, throughputTps: 36, pricing: '$0.36 / $0.40', inputCostPer1M: 0.36, outputCostPer1M: 0.4, recommended: false, available: true, sortOrder: 14, description: '32k context, ~331ms / 36 t/s, $0.36/$0.40 per 1M. Strong structured reasoning.' },
  { id: 'qwen/qwen-2.5-coder-32b-instruct', name: 'Qwen 2.5 Coder 32B Instruct', provider: 'openrouter', badge: 'Tech Roles', contextWindow: 32768, latencyMs: 307, throughputTps: 42, pricing: '$0.66 / $1.00', inputCostPer1M: 0.66, outputCostPer1M: 1.0, recommended: false, available: true, sortOrder: 15, description: '32k context, ~307ms / 42 t/s, $0.66/$1.00 per 1M. Strong on technical stack matching.' },
  { id: 'mistralai/mistral-nemo', name: 'Mistral Nemo', provider: 'openrouter', badge: 'Lowest Cost', contextWindow: 131072, latencyMs: 673, throughputTps: 64, pricing: '$0.017 / $0.023', inputCostPer1M: 0.01748, outputCostPer1M: 0.0228, recommended: false, available: true, sortOrder: 16, description: '131k context, ~673ms / 64 t/s, $0.017/$0.023 per 1M. Lowest-cost cloud option.' },
  { id: 'meta-llama/llama-3.1-8b-instruct', name: 'Meta Llama 3.1 8B Instruct', provider: 'openrouter', badge: 'Budget Fast', contextWindow: 131072, latencyMs: 518, throughputTps: 85, pricing: '$0.02 / $0.04', inputCostPer1M: 0.02, outputCostPer1M: 0.04, recommended: false, available: true, sortOrder: 17, description: '131k context, ~518ms / 85 t/s, $0.02/$0.04 per 1M. Ultra-cheap fast filtering.' },
  { id: 'meta-llama/llama-3.1-70b-instruct', name: 'Meta Llama 3.1 70B Instruct', provider: 'openrouter', badge: 'High Speed 70B', contextWindow: 131072, latencyMs: 468, throughputTps: 104, pricing: '$0.72 / $0.72', inputCostPer1M: 0.72, outputCostPer1M: 0.72, recommended: false, available: true, sortOrder: 18, description: '131k context, ~468ms / 104 t/s, $0.72/$0.72 per 1M.' },
  { id: 'meta-llama/llama-3.2-3b-instruct', name: 'Meta Llama 3.2 3B Instruct', provider: 'openrouter', badge: '183 t/s', contextWindow: 131072, latencyMs: 198, throughputTps: 183, pricing: '$0.05 / $0.33', inputCostPer1M: 0.05, outputCostPer1M: 0.33, recommended: false, available: true, sortOrder: 19, description: '131k context, ~198ms / 183 t/s, $0.05/$0.33 per 1M. Lowest latency small model.' },
  { id: 'openai/gpt-4o', name: 'OpenAI GPT-4o', provider: 'openrouter', badge: 'Flagship', contextWindow: 128000, latencyMs: 807, throughputTps: 58, pricing: '$2.50 / $10.00', inputCostPer1M: 2.5, outputCostPer1M: 10.0, recommended: false, available: true, sortOrder: 20, description: '128k context, ~807ms / 58 t/s, $2.50/$10.00 per 1M. Frontier quality for high-stakes outreach.' },
  { id: 'openai/gpt-4o-2024-11-20', name: 'OpenAI GPT-4o (2024-11-20)', provider: 'openrouter', badge: 'Snapshot', contextWindow: 128000, latencyMs: null, throughputTps: null, pricing: '$2.50 / $10.00', inputCostPer1M: 2.5, outputCostPer1M: 10.0, recommended: false, available: true, sortOrder: 21, description: '128k context, $2.50/$10.00 per 1M. Pinned November 2024 GPT-4o snapshot.' },
  { id: 'openai/gpt-4o-2024-08-06', name: 'OpenAI GPT-4o (2024-08-06)', provider: 'openrouter', badge: 'Snapshot', contextWindow: 128000, latencyMs: null, throughputTps: null, pricing: '$2.50 / $10.00', inputCostPer1M: 2.5, outputCostPer1M: 10.0, recommended: false, available: true, sortOrder: 22, description: '128k context, $2.50/$10.00 per 1M. Pinned August 2024 GPT-4o snapshot.' },
  { id: 'openai/gpt-4o-2024-05-13', name: 'OpenAI GPT-4o (2024-05-13)', provider: 'openrouter', badge: 'Legacy 4o', contextWindow: 128000, latencyMs: 1700, throughputTps: 71, pricing: '$5.00 / $15.00', inputCostPer1M: 5.0, outputCostPer1M: 15.0, recommended: false, available: true, sortOrder: 23, description: '128k context, ~1.7s / 71 t/s, $5.00/$15.00 per 1M.' },
  { id: 'openai/gpt-4o-mini-2024-07-18', name: 'OpenAI GPT-4o-mini (2024-07-18)', provider: 'openrouter', badge: 'Pinned Mini', contextWindow: 128000, latencyMs: 522, throughputTps: 61, pricing: '$0.15 / $0.60', inputCostPer1M: 0.15, outputCostPer1M: 0.6, recommended: false, available: true, sortOrder: 24, description: '128k context, ~522ms / 61 t/s, $0.15/$0.60 per 1M.' },
  { id: 'cohere/command-r-08-2024', name: 'Cohere Command R (08-2024)', provider: 'openrouter', badge: 'Cohere', contextWindow: 128000, latencyMs: 370, throughputTps: 17, pricing: '$0.15 / $0.60', inputCostPer1M: 0.15, outputCostPer1M: 0.6, recommended: false, available: true, sortOrder: 25, description: '128k context, ~370ms / 17 t/s, $0.15/$0.60 per 1M.' },
  { id: 'cohere/command-r-plus-08-2024', name: 'Cohere Command R+ (08-2024)', provider: 'openrouter', badge: 'Cohere Pro', contextWindow: 128000, latencyMs: 278, throughputTps: 44, pricing: '$2.50 / $10.00', inputCostPer1M: 2.5, outputCostPer1M: 10.0, recommended: false, available: true, sortOrder: 26, description: '128k context, ~278ms / 44 t/s, $2.50/$10.00 per 1M.' },
  { id: 'google/gemma-2-27b-it', name: 'Google Gemma 2 27B', provider: 'openrouter', badge: 'Gemma 2', contextWindow: 8192, latencyMs: 1500, throughputTps: 26, pricing: '$0.65 / $0.65', inputCostPer1M: 0.65, outputCostPer1M: 0.65, recommended: false, available: true, sortOrder: 27, description: '8k context, ~1.5s / 26 t/s, $0.65/$0.65 per 1M.' },
  { id: 'thedrummer/unslopnemo-12b', name: 'TheDrummer UnslopNemo 12B', provider: 'openrouter', badge: '1M Context', contextWindow: 1024000, latencyMs: 548, throughputTps: 40, pricing: '$0.40 / $0.40', inputCostPer1M: 0.4, outputCostPer1M: 0.4, recommended: false, available: true, sortOrder: 28, description: '1M context, ~548ms / 40 t/s, $0.40/$0.40 per 1M.' },
  { id: 'sao10k/l3-lunaris-8b', name: 'Sao10K Llama 3 8B Lunaris', provider: 'openrouter', badge: '8B Creative', contextWindow: 8192, latencyMs: null, throughputTps: null, pricing: '$0.04 / $0.05', inputCostPer1M: 0.04, outputCostPer1M: 0.05, recommended: false, available: true, sortOrder: 29, description: '8k context, $0.04/$0.05 per 1M.' },
  { id: 'gryphe/mythomax-l2-13b', name: 'MythoMax 13B', provider: 'openrouter', badge: 'Creative 13B', contextWindow: 4096, latencyMs: null, throughputTps: null, pricing: '$0.08 / $0.11', inputCostPer1M: 0.08, outputCostPer1M: 0.11, recommended: false, available: true, sortOrder: 30, description: '4k context, $0.08/$0.11 per 1M.' },
  { id: 'llama3.2', name: 'Llama 3.2 (Local)', provider: 'ollama', badge: 'Offline', contextWindow: 131072, latencyMs: null, throughputTps: null, pricing: 'Free (Local)', inputCostPer1M: 0, outputCostPer1M: 0, recommended: false, available: true, sortOrder: 31, description: 'Runs locally via Ollama at $0 cost when no cloud key is active or as last-resort fallback.' },
];

export const FALLBACK_AI_MODELS = DEFAULT_AI_MODELS;

export function isFreeAiModel(model: Partial<AiModelInfo> | undefined | null): boolean {
  if (!model) return false;
  if (model.provider === 'ollama') return true;
  if (
    typeof model.inputCostPer1M === 'number' &&
    typeof model.outputCostPer1M === 'number' &&
    model.inputCostPer1M === 0 &&
    model.outputCostPer1M === 0
  ) {
    return true;
  }
  const pricing = String(model.pricing || '').toLowerCase();
  return pricing.includes('free') || pricing === '$0' || pricing === '$0.00';
}

export function formatAiModelOption(model: AiModelInfo): DarkSelectOption<string> {
  const providerTag = PROVIDER_LABELS[model.provider] || model.provider;
  const suffix = model.badge ? ` - ${model.badge}` : '';
  return {
    value: model.id,
    label: `${model.name} (${providerTag})${suffix}`,
    description: model.description,
    provider: model.provider,
    pricing: model.pricing,
    contextWindow: model.contextWindow,
    isFree: isFreeAiModel(model),
  };
}
