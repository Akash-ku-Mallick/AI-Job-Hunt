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
  useSaveEmailOAuthMutation,
} = systemApi;
