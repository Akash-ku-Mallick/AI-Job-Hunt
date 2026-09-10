import { baseApi } from './baseApi';

export interface JdAutomationHistoryResponse {
  success: boolean;
  count: number;
  jobs: any[];
}

export const jdAutomationApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    getJdHistory: builder.query<JdAutomationHistoryResponse, void>({
      query: () => '/jd-automation/history',
      providesTags: ['JdHistory'],
    }),

    analyzeJd: builder.mutation<any, { url?: string; text?: string }>({
      query: (body) => ({
        url: '/jd-automation',
        method: 'POST',
        body,
      }),
      invalidatesTags: ['JdHistory', 'Jobs', 'HRContacts', 'Activities'],
    }),

    refineEmailPrompt: builder.mutation<
      { success: boolean; result: string },
      { prompt: string; draft: { subject: string; body: string } }
    >({
      query: (body) => ({
        url: '/jd-automation/prompt',
        method: 'POST',
        body,
      }),
    }),
  }),
});

export const {
  useGetJdHistoryQuery,
  useAnalyzeJdMutation,
  useRefineEmailPromptMutation,
} = jdAutomationApi;
