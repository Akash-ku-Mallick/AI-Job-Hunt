import { baseApi } from './baseApi';
import { IJdOutreachConfig } from '@/types/jdOutreachConfig';

export interface JdAutomationHistoryParams {
  page?: number;
  pageSize?: number;
  status?: string;
  search?: string;
}

export interface JdAutomationHistoryCounts {
  all: number;
  autoApplied: number;
  sent: number;
  filtered: number;
  pending: number;
  failed?: number;
  replied?: number;
}

export interface JdAutomationHistoryResponse {
  success: boolean;
  count: number;
  total?: number;
  page?: number;
  pageSize?: number;
  totalPages?: number;
  counts?: JdAutomationHistoryCounts;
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

export type OutreachMessageKind = 'email' | 'followup' | 'linkedin_note' | 'inmail' | 'whatsapp' | 'reply' | 'subjects';

export interface WriteMessageRequest {
  kind: OutreachMessageKind;
  title: string;
  company: string;
  description?: string;
  research?: string;
  recruiter?: { name?: string; title?: string } | null;
  previous?: { subject?: string; body?: string; sentAt?: string } | null;
  /** The draft currently on screen, so a new variant is forced to differ from it */
  currentDraft?: string;
  /** Current email subject line so regeneration avoids repeating it */
  currentSubject?: string;
}

export interface SubjectOption {
  angle: string;
  subject: string;
}

export interface WriteMessageResponse {
  success: boolean;
  subject: string;
  subjects?: SubjectOption[];
  body?: string;
  archetype?: string;
  pair?: { requirement: string; achievement: string };
  source: 'ai' | 'repaired' | 'template';
  checks: string[];
}

export const jdAutomationApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    getJdHistory: builder.query<JdAutomationHistoryResponse, JdAutomationHistoryParams | void>({
      query: (params) => ({
        url: '/jd-automation/history',
        params: params
          ? {
              page: params.page,
              pageSize: params.pageSize,
              status: params.status,
              search: params.search || undefined,
            }
          : undefined,
      }),
      providesTags: ['JdHistory'],
    }),

    getJdHistoryById: builder.query<{ success: boolean; job: any }, string>({
      query: (id) => `/jd-automation/history/${encodeURIComponent(id)}`,
      providesTags: (_res, _err, id) => [{ type: 'JdHistory', id }],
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

    writeOutreachMessage: builder.mutation<WriteMessageResponse, WriteMessageRequest>({
      query: (body) => ({
        url: '/jd-automation/write-message',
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

    getJdOutreachConfig: builder.query<IJdOutreachConfig, void>({
      query: () => '/jd-automation/config',
      providesTags: ['JdOutreachConfig'],
    }),

    updateJdOutreachConfig: builder.mutation<{ success: boolean; config: IJdOutreachConfig }, Partial<IJdOutreachConfig>>({
      query: (body) => ({
        url: '/jd-automation/config',
        method: 'POST',
        body,
      }),
      invalidatesTags: ['JdOutreachConfig'],
    }),
  }),
});

export const {
  useGetJdHistoryQuery,
  useGetJdHistoryByIdQuery,
  useAnalyzeJdMutation,
  useRefineEmailPromptMutation,
  useRecordJdOutreachMutation,
  useWriteOutreachMessageMutation,
  useGenerateTailoredResumeMutation,
  useGetTailoredResumeQuery,
  useGetJdOutreachConfigQuery,
  useUpdateJdOutreachConfigMutation,
} = jdAutomationApi;
