import { baseApi } from './baseApi';

export interface IndeedConfigData {
  keywords?: string[];
  location?: string;
  maxPages?: number;
  [key: string]: any;
}

export interface HiristConfigData {
  role?: string;
  location?: string;
  minexp?: string;
  maxexp?: string;
  posting?: string;
  workMode?: string;
  customUrl?: string;
  salaryMin?: string;
  salaryCurrency?: string;
  salaryPeriod?: string;
  customInstructions?: string;
  minScore?: number;
  llmModel?: string;
  resumeLink?: string;
  [key: string]: any;
}

export interface LinkedInSearchTarget {
  location: string;
  role: string;
  salaryMin?: string;
  salaryCurrency?: string;
  salaryPeriod?: string;
  workMode: string[]; // ["1", "2"] where 1=On-site, 2=Remote, 3=Hybrid
  llmModel?: string;
  customInstructions?: string;
}

export interface LinkedinConfigData {
  minScore: number;
  llmModel: string;
  searches: LinkedInSearchTarget[];
  // Legacy / fallback fields
  role?: string;
  location?: string;
  workMode?: string | string[];
  salaryMin?: string;
  salaryCurrency?: string;
  salaryPeriod?: string;
  customInstructions?: string;
  resumeLink?: string;
  customUrl?: string;
  sessionCookie?: string;
  keywords?: string[];
  [key: string]: any;
}

export interface NaukriConfigData {
  role?: string;
  location?: string;
  experience?: string;
  jobAge?: string;
  workMode?: string;
  customUrl?: string;
  salaryMin?: string;
  salaryCurrency?: string;
  salaryPeriod?: string;
  customInstructions?: string;
  minScore?: number;
  llmModel?: string;
  [key: string]: any;
}

export interface AiPromptConfigData {
  systemPrompt?: string;
  temperature?: number;
  model?: string;
  [key: string]: any;
}

export interface TelegramChatsResponse {
  chats: { id: string; name: string }[];
}

export const configsApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    getIndeedConfig: builder.query<IndeedConfigData, void>({
      query: () => '/indeed-config',
      providesTags: ['EmailConfig'],
    }),

    updateIndeedConfig: builder.mutation<
      { success: boolean; message: string },
      IndeedConfigData
    >({
      query: (body) => ({
        url: '/indeed-config',
        method: 'POST',
        body,
      }),
      invalidatesTags: ['EmailConfig'],
    }),

    getHiristConfig: builder.query<HiristConfigData, void>({
      query: () => '/hirist-config',
      providesTags: ['EmailConfig'],
    }),

    updateHiristConfig: builder.mutation<
      { success: boolean; message: string },
      HiristConfigData
    >({
      query: (body) => ({
        url: '/hirist-config',
        method: 'POST',
        body,
      }),
      invalidatesTags: ['EmailConfig'],
    }),

    getNaukriConfig: builder.query<NaukriConfigData, void>({
      query: () => '/naukri-config',
      providesTags: ['EmailConfig'],
    }),

    updateNaukriConfig: builder.mutation<
      { success: boolean; message: string },
      NaukriConfigData
    >({
      query: (body) => ({
        url: '/naukri-config',
        method: 'POST',
        body,
      }),
      invalidatesTags: ['EmailConfig'],
    }),

    getLinkedinConfig: builder.query<LinkedinConfigData, void>({
      query: () => '/linkedin-config',
      providesTags: ['EmailConfig'],
    }),

    updateLinkedinConfig: builder.mutation<
      { success: boolean; message: string },
      LinkedinConfigData
    >({
      query: (body) => ({
        url: '/linkedin-config',
        method: 'POST',
        body,
      }),
      invalidatesTags: ['EmailConfig'],
    }),

    getAiPromptConfig: builder.query<AiPromptConfigData, void>({
      query: () => '/jd-automation/prompt/config',
      providesTags: ['EmailConfig'],
    }),

    updateAiPromptConfig: builder.mutation<
      { success: boolean; message: string },
      AiPromptConfigData
    >({
      query: (body) => ({
        url: '/jd-automation/prompt/config',
        method: 'POST',
        body,
      }),
      invalidatesTags: ['EmailConfig'],
    }),

    getTelegramChats: builder.query<TelegramChatsResponse, void>({
      query: () => '/email/telegram-chats',
      providesTags: ['EmailConfig'],
    }),

    testInboundEmail: builder.mutation<{ success: boolean; message: string }, any>({
      query: (body) => ({
        url: '/email/test-inbound',
        method: 'POST',
        body,
      }),
    }),

    testEmailConfig: builder.mutation<
      { success: boolean; message: string },
      { email: string; password?: string; host?: string; port?: string }
    >({
      query: (body) => ({
        url: '/email-test',
        method: 'POST',
        body,
      }),
    }),

    refineTemplate: builder.mutation<
      { success: boolean; template: { subject: string; body: string } },
      { prompt: string; subject?: string; body?: string; currentTemplate?: { subject: string; body: string } }
    >({
      query: (body) => ({
        url: '/email-config/refine-template',
        method: 'POST',
        body,
      }),
      invalidatesTags: ['EmailConfig'],
    }),
  }),
});

export const {
  useGetIndeedConfigQuery,
  useUpdateIndeedConfigMutation,
  useGetHiristConfigQuery,
  useUpdateHiristConfigMutation,
  useGetNaukriConfigQuery,
  useUpdateNaukriConfigMutation,
  useGetLinkedinConfigQuery,
  useUpdateLinkedinConfigMutation,
  useGetAiPromptConfigQuery,
  useUpdateAiPromptConfigMutation,
  useGetTelegramChatsQuery,
  useLazyGetTelegramChatsQuery,
  useTestInboundEmailMutation,
  useTestEmailConfigMutation,
  useRefineTemplateMutation,
} = configsApi;
