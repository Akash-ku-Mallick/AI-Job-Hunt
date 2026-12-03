import { baseApi } from './baseApi';
import {
  UserSearchConfig,
  ProviderMeta,
  LinkedInSearchTarget,
  LinkedinConfigData,
  IndeedConfigData,
  IndeedSearchTarget,
  HiristConfigData,
  NaukriConfigData,
  WellfoundConfigData,
  GreenhouseConfigData,
} from '@/types/configs';

export type {
  UserSearchConfig,
  ProviderMeta,
  LinkedInSearchTarget,
  LinkedinConfigData,
  IndeedConfigData,
  IndeedSearchTarget,
  HiristConfigData,
  NaukriConfigData,
  WellfoundConfigData,
  GreenhouseConfigData,
};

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

    getWellfoundConfig: builder.query<WellfoundConfigData, void>({
      query: () => '/wellfound-config',
      providesTags: ['EmailConfig'],
    }),

    updateWellfoundConfig: builder.mutation<
      { success: boolean; message: string },
      WellfoundConfigData
    >({
      query: (body) => ({
        url: '/wellfound-config',
        method: 'POST',
        body,
      }),
      invalidatesTags: ['EmailConfig'],
    }),

    getGreenhouseConfig: builder.query<GreenhouseConfigData, void>({
      query: () => '/greenhouse-config',
      providesTags: ['EmailConfig'],
    }),

    updateGreenhouseConfig: builder.mutation<
      { success: boolean; message: string },
      GreenhouseConfigData
    >({
      query: (body) => ({
        url: '/greenhouse-config',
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

    getUserConfig: builder.query<UserSearchConfig, void>({
      query: () => '/user-config',
      providesTags: ['EmailConfig'],
    }),

    updateUserConfig: builder.mutation<
      { success: boolean; config: UserSearchConfig },
      Partial<UserSearchConfig>
    >({
      query: (body) => ({
        url: '/user-config',
        method: 'POST',
        body,
      }),
      invalidatesTags: ['EmailConfig'],
    }),

    getAvailableProviders: builder.query<
      { providers: ProviderMeta[]; enabledProviders: ProviderMeta[] },
      void
    >({
      query: () => '/user-config/providers',
      providesTags: ['EmailConfig'],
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
  useGetWellfoundConfigQuery,
  useUpdateWellfoundConfigMutation,
  useGetGreenhouseConfigQuery,
  useUpdateGreenhouseConfigMutation,
  useGetLinkedinConfigQuery,
  useUpdateLinkedinConfigMutation,
  useGetUserConfigQuery,
  useUpdateUserConfigMutation,
  useGetAvailableProvidersQuery,
  useGetAiPromptConfigQuery,
  useUpdateAiPromptConfigMutation,
  useGetTelegramChatsQuery,
  useLazyGetTelegramChatsQuery,
  useTestInboundEmailMutation,
  useTestEmailConfigMutation,
  useRefineTemplateMutation,
} = configsApi;
