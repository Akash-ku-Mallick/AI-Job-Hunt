import { baseApi } from './baseApi';

export interface HRContactItem {
  _id: string;
  firstName?: string;
  lastName?: string;
  company_name?: string;
  job_title?: string;
  proEmail?: string;
  linkedinEmail?: string;
  linkedinUrl?: string;
  verificationStatus?: string;
  emailSent?: string;
  status?: string;
  tags?: string[];
  sentEmailsHistory?: any[];
  updated_at?: string;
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
  }),
});

export const {
  useGetHrContactsQuery,
  useUnlinkHrContactMutation,
  useUploadHrPipelineMutation,
} = hrContactsApi;
