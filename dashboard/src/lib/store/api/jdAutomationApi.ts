import { baseApi } from './baseApi';

export interface JdAutomationHistoryResponse {
  success: boolean;
  count: number;
  jobs: any[];
}

export interface TailoredResumeReusedFrom {
  jobTitle: string;
  company: string;
  referenceUrl: string;
}

export interface TailoredResume {
  publicId: string;
  filename: string;
  previewUrl: string;
  createdAt: string;
  jobTitle: string;
  company: string;
  reused?: boolean;
  similarity?: number;
  reusedFrom?: TailoredResumeReusedFrom | null;
  jdKeys?: string[];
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

    recordJdOutreach: builder.mutation<
      { success: boolean; message: string; job?: any },
      { referenceUrl: string; channel: "email" | "whatsapp" | "linkedin" | "sms" | "call"; to?: string; subject?: string; body: string }
    >({
      query: (body) => ({
        url: '/jd-automation/outreach',
        method: 'POST',
        body,
      }),
      invalidatesTags: ['JdHistory', 'Jobs', 'Activities'],
    }),

    generateTailoredResume: builder.mutation<
      { success: boolean; tailoredResume: TailoredResume; reused: boolean },
      { jobTitle: string; company: string; jobDescription: string; referenceUrl: string; force?: boolean }
    >({
      query: (body) => ({
        url: '/jd-automation/tailored-resume',
        method: 'POST',
        body,
      }),
      // Invalidate every job, not just this one: regenerating moves jobs that reused this
      // job's old resume onto the new file, and the old PDF is deleted
      invalidatesTags: ['TailoredResume'],
    }),

    getTailoredResume: builder.query<
      { tailoredResume: TailoredResume | null },
      { referenceUrl: string }
    >({
      query: ({ referenceUrl }) => ({
        url: '/jd-automation/tailored-resume',
        params: { referenceUrl },
      }),
      providesTags: (_result, _error, { referenceUrl }) => [{ type: 'TailoredResume', id: referenceUrl }],
    }),
  }),
});

export const {
  useGetJdHistoryQuery,
  useAnalyzeJdMutation,
  useRefineEmailPromptMutation,
  useRecordJdOutreachMutation,
  useGenerateTailoredResumeMutation,
  useGetTailoredResumeQuery,
} = jdAutomationApi;
