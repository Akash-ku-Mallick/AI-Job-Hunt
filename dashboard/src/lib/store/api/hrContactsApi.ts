import { baseApi } from './baseApi';

export interface HREmailItem {
  email: string;
  type?: 'work' | 'personal' | 'linkedin' | 'other';
  source?: 'SYSTEM_PREDICTED' | 'SMTP_VERIFIED' | 'USER_PROVIDED' | 'COMMUNITY_VERIFIED';
  validationStatus?:
    | 'deliverable'
    | 'catch_all'
    | 'undeliverable'
    | 'pending_validation'
    | 'pending_admin_review'
    | 'admin_approved'
    | 'admin_rejected'
    | 'user_reported_invalid';
  emailConfidence?: number;
  isCatchAll?: boolean;
  isPrimary?: boolean;
  validVotes?: number;
  bounceReports?: number;
  adminApproved?: boolean;
  addedBy?: {
    userId?: string;
    userName?: string;
    userEmail?: string;
  };
  createdAt?: string;
}

export interface HRContactItem {
  _id: string;
  firstName?: string;
  lastName?: string;
  company_name?: string;
  company_website?: string;
  job_title?: string;
  occupation?: string;
  proEmail?: string;
  linkedinEmail?: string;
  linkedinUrl?: string;
  emails?: HREmailItem[];
  emailSource?: string;
  proPhone?: string;
  phone?: string;
  verificationStatus?: string;
  isCatchAll?: boolean;
  emailConfidence?: number;
  emailSent?: string;
  lastEmailSentDate?: string;
  status?: string;
  tags?: string[];
  contributedBy?: {
    userId?: string;
    userEmail?: string;
    userName?: string;
  };
  contributors?: string[];
  feedbackMetrics?: {
    validVotes?: number;
    invalidVotes?: number;
    bounceCount?: number;
    lastFeedbackAt?: string;
  };
  myEmailFeedback?: Record<string, 'VALID' | 'BOUNCED' | 'WRONG_PERSON'>;
  isSharedPool?: boolean;
  sentEmailsHistory?: any[];
  updated_at?: string;
  [key: string]: any;
}

export interface HRContactsResponse {
  contacts: HRContactItem[];
  dbConnected: boolean;
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
  stats: {
    totalProspects: number;
    enrichedCompanies: number;
  };
}

export const hrContactsApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    getHrContacts: builder.query<
      HRContactsResponse,
      { search?: string; company?: string; page?: number; limit?: number } | void
    >({
      query: (params) => {
        const queryParams = new URLSearchParams();
        if (params?.search) queryParams.set('search', params.search);
        if (params?.company) queryParams.set('company', params.company);
        if (params?.page) queryParams.set('page', params.page.toString());
        if (params?.limit) queryParams.set('limit', params.limit.toString());
        const qStr = queryParams.toString();
        return `/hr-contacts${qStr ? `?${qStr}` : ''}`;
      },
      providesTags: ['HRContacts'],
    }),

    unlinkHrContact: builder.mutation<
      { success: boolean; message: string },
      { contactId: string; companyName?: string }
    >({
      query: (body) => ({
        url: '/contacts/unlink',
        method: 'POST',
        body,
      }),
      async onQueryStarted({ contactId }, { dispatch, queryFulfilled }) {
        const patchResult = dispatch(
          hrContactsApi.util.updateQueryData('getHrContacts', undefined, (draft) => {
            if (draft && Array.isArray(draft.contacts)) {
              draft.contacts = draft.contacts.filter((c) => c._id !== contactId);
              if (draft.pagination) {
                draft.pagination.total = Math.max(0, draft.pagination.total - 1);
              }
            }
          })
        );
        try {
          await queryFulfilled;
        } catch {
          patchResult.undo();
        }
      },
      invalidatesTags: ['HRContacts', 'Activities'],
    }),

    uploadHrPipeline: builder.mutation<{ success: boolean; message: string }, FormData>({
      query: (formData) => ({
        url: '/hr-pipeline',
        method: 'POST',
        body: formData,
      }),
      invalidatesTags: ['HRContacts', 'Jobs', 'Activities'],
    }),

    getRelations: builder.query<{ relations: any[] }, void>({
      query: () => '/relations',
      providesTags: ['HRContacts', 'Jobs'],
    }),

    submitEmailFeedback: builder.mutation<
      { success: boolean; message: string; emailItem?: HREmailItem; feedbackMetrics?: any },
      { contactId: string; email: string; status: 'VALID' | 'BOUNCED' | 'WRONG_PERSON'; comment?: string }
    >({
      query: (body) => ({
        url: '/contacts/feedback',
        method: 'POST',
        body,
      }),
      invalidatesTags: ['HRContacts', 'Jobs', 'Activities'],
    }),

    addHrEmail: builder.mutation<
      { success: boolean; message: string; emailItem?: HREmailItem },
      { contactId: string; email: string; type?: string }
    >({
      query: (body) => ({
        url: '/contacts/add-email',
        method: 'POST',
        body,
      }),
      invalidatesTags: ['HRContacts', 'Jobs', 'Activities'],
    }),
  }),
});

export const {
  useGetHrContactsQuery,
  useUnlinkHrContactMutation,
  useUploadHrPipelineMutation,
  useGetRelationsQuery,
  useSubmitEmailFeedbackMutation,
  useAddHrEmailMutation,
} = hrContactsApi;

