import { baseApi } from './baseApi';

export interface IndeedConfigData {
  keywords?: string[];
  location?: string;
  maxPages?: number;
  [key: string]: any;
}

export interface LinkedinConfigData {
  sessionCookie?: string;
  keywords?: string[];
  location?: string;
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
