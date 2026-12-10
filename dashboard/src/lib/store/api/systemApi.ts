import { AiModelInfo, AiModelsCatalogResponse } from '@/lib/aiModels';
import { baseApi } from './baseApi';

export interface SystemHealthCheckItem {
  id: string;
  name: string;
  category: 'DATABASE' | 'PYTHON' | 'STORAGE' | 'AI' | 'EMAIL' | 'BROWSER' | 'RESUME' | 'AUTH';
  status: 'PASS' | 'WARN' | 'FAIL';
  required: boolean;
  message: string;
  details?: string;
  fixGuide?: string;
}

export interface SystemHealthResponse {
  timestamp: string;
  overallStatus: 'PASS' | 'WARN' | 'FAIL';
  passedCount: number;
  totalCount: number;
  checks: SystemHealthCheckItem[];
}

export interface AiPreferencesResponse {
  aiModelQueue: string[];
  providers: {
    groq: boolean;
    openrouter: boolean;
    ollama: boolean;
  };
  openrouterCredits: {
    totalCredits: number | null;
    totalUsage: number | null;
    remaining: number | null;
    error?: string;
  } | null;
  usage: {
    todayRequests: number;
    todayTokens: number;
    todayCostUsd: number;
    monthRequests: number;
    monthTokens: number;
    monthCostUsd: number;
    byProvider: Record<string, { requests: number; tokens: number; costUsd: number }>;
  };
}

export interface SaveEmailOAuthRequest {
  authMode: string;
  clientId?: string;
  clientSecret?: string;
  telegramBotToken?: string;
  telegramChatId?: string;
}

export const systemApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    getSystemHealth: builder.query<SystemHealthResponse, { refresh?: boolean } | void>({
      query: (params) => (params?.refresh ? '/system/health?refresh=1' : '/system/health'),
      providesTags: ['SystemHealth'],
    }),

    getAiModels: builder.query<AiModelsCatalogResponse, { includeAll?: boolean } | void>({
      query: (params) => (params?.includeAll ? '/system/ai-models?includeAll=1' : '/system/ai-models'),
      providesTags: ['AiModels'],
    }),

    createAiModel: builder.mutation<{ success: boolean; model: AiModelInfo }, Partial<AiModelInfo>>({
      query: (body) => ({ url: '/system/ai-models', method: 'POST', body }),
      invalidatesTags: ['AiModels'],
    }),

    updateAiModel: builder.mutation<{ success: boolean; model: AiModelInfo }, Partial<AiModelInfo> & { id: string }>({
      query: (body) => ({ url: '/system/ai-models', method: 'PUT', body }),
      invalidatesTags: ['AiModels'],
    }),

    deleteAiModel: builder.mutation<{ success: boolean; deletedId: string }, string>({
      query: (id) => ({ url: `/system/ai-models?id=${encodeURIComponent(id)}`, method: 'DELETE' }),
      invalidatesTags: ['AiModels'],
    }),

    getAiPreferences: builder.query<AiPreferencesResponse, void>({
      query: () => '/profile/ai-preferences',
      providesTags: ['AiPreferences'],
    }),

    updateAiPreferences: builder.mutation<{ success: boolean; aiModelQueue: string[] }, { aiModelQueue: string[] }>({
      query: (body) => ({ url: '/profile/ai-preferences', method: 'PUT', body }),
      invalidatesTags: ['AiPreferences'],
    }),

    saveEmailOAuth: builder.mutation<
      { success: boolean; error?: string },
      SaveEmailOAuthRequest
    >({
      query: (body) => ({
        url: '/email/oauth',
        method: 'POST',
        body,
      }),
      invalidatesTags: ['EmailOAuth', 'EmailConfig', 'SystemHealth'],
    }),
  }),
});

export const {
  useGetSystemHealthQuery,
  useLazyGetSystemHealthQuery,
  useGetAiModelsQuery,
  useCreateAiModelMutation,
  useUpdateAiModelMutation,
  useDeleteAiModelMutation,
  useGetAiPreferencesQuery,
  useUpdateAiPreferencesMutation,
  useSaveEmailOAuthMutation,
} = systemApi;
