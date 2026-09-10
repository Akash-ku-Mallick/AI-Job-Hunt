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
  useRefineEmailPromptMutation,
} = jdAutomationApi;
