import { baseApi } from './baseApi';

export interface EmailConfigData {
  provider: string;
  host: string;
  port: string;
  email: string;
  password?: string;
  template?: {
    subject: string;
    body: string;
  };
}

export interface SendEmailRequest {
  jobTitle?: string;
  company?: string;
  contactEmail: string | string[];
  to?: string | string[];
  cc?: string | string[];
  bcc?: string | string[];
  emailBody: string;
  subject?: string;
  folderName?: string;
  referenceUrl?: string;
  forceSend?: boolean;
  resumeMode?: 'current' | 'tailored' | 'none';
  tailoredResumePublicId?: string;
  agencyId?: string;
  customAttachments?: { filename: string; contentBase64: string; contentType?: string }[];
  threadId?: string;
  inReplyTo?: string;
  references?: string[];
}

export const emailConfigApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    getEmailConfig: builder.query<EmailConfigData, void>({
      query: () => '/email-config',
      providesTags: ['EmailConfig'],
    }),

    updateEmailConfig: builder.mutation<
      { success: boolean; message: string },
      EmailConfigData
    >({
      query: (body) => ({
        url: '/email-config',
        method: 'POST',
        body,
      }),
      invalidatesTags: ['EmailConfig'],
    }),

    sendOutreachEmail: builder.mutation<
      { success: boolean; messageId?: string; threadId?: string; attachmentCount?: number; attachmentName?: string; alreadySent?: boolean; error?: string },
      SendEmailRequest
    >({
      query: (body) => ({
        url: '/email',
        method: 'POST',
        body,
      }),
      invalidatesTags: ['Jobs', 'HRContacts', 'Activities', 'JdHistory', 'Agencies', 'EmailThreads'],
    }),
  }),
});

export const {
  useGetEmailConfigQuery,
  useUpdateEmailConfigMutation,
  useSendOutreachEmailMutation,
} = emailConfigApi;
