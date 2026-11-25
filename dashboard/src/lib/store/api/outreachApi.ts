import { baseApi } from './baseApi';
import { jobsApi } from './jobsApi';

export interface SendPhoneOutreachRequest {
  jobTitle?: string;
  company?: string;
  contactPhone: string;
  messageText: string;
  referenceUrl?: string;
  channel?: 'whatsapp' | 'sms' | 'call';
}

export interface SendPhoneOutreachResponse {
  success: boolean;
  waUrl?: string;
  telUrl?: string;
  phone?: string;
  messageText?: string;
  error?: string;
}

export interface ManualContactRequest {
  firstName?: string;
  lastName?: string;
  companyName?: string;
  company_name?: string;
  proEmail?: string;
  proPhone?: string;
  email?: string;
  job_title?: string;
  linkedinUrl?: string;
  [key: string]: any;
}

export const outreachApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    sendPhoneOutreach: builder.mutation<SendPhoneOutreachResponse, SendPhoneOutreachRequest>({
      query: (body) => ({
        url: '/outreach/phone',
        method: 'POST',
        body,
      }),
      invalidatesTags: ['Jobs', 'HRContacts', 'Activities', 'JdHistory'],
    }),

    updateSheet: builder.mutation<
      { success: boolean; message?: string },
      { jobTitle: string; company: string; status: string }
    >({
      query: (body) => ({
        url: '/sheet',
        method: 'POST',
        body,
      }),
      invalidatesTags: ['Jobs', 'Activities'],
    }),

    manualAddContact: builder.mutation<
      { success: boolean; contact?: any; error?: string },
      ManualContactRequest
    >({
      query: (body) => ({
        url: '/contacts/manual',
        method: 'POST',
        body,
      }),
      invalidatesTags: ['HRContacts', 'Activities'],
    }),

    blacklistJobCompany: builder.mutation<
      { success: boolean; message: string },
      { companyName?: string; company?: string; reason?: string }
    >({
      query: (body) => ({
        url: '/jobs/blacklist',
        method: 'POST',
        body: {
          companyName: body.companyName || body.company,
          reason: body.reason,
        },
      }),
      async onQueryStarted(arg, { dispatch, queryFulfilled }) {
        const targetComp = (arg.companyName || arg.company || '').trim().toLowerCase();
        const patchBlacklist = dispatch(
          outreachApi.util.updateQueryData('getBlacklist', undefined, (draft) => {
            if (draft && Array.isArray(draft.blacklist)) {
              draft.blacklist.push({
                _id: 'temp-' + Date.now(),
                companyName: arg.companyName || arg.company,
                reason: arg.reason || 'Manual blacklist',
                dateAdded: new Date().toISOString(),
              });
            }
          })
        );
        const patchJobs = dispatch(
          jobsApi.util.updateQueryData('getJobs', undefined, (draft) => {
            if (draft && Array.isArray(draft.jobs) && targetComp) {
              draft.jobs = draft.jobs.filter((j) => {
                const comp = (j.company || j.Company || '').trim().toLowerCase();
                return comp !== targetComp;
              });
              draft.total = draft.jobs.length;
            }
          })
        );
        try {
          await queryFulfilled;
        } catch {
          patchBlacklist.undo();
          patchJobs.undo();
        }
      },
      invalidatesTags: ['Jobs', 'HRContacts', 'Activities'],
    }),

    getBlacklist: builder.query<{ success: boolean; blacklist: any[] }, void>({
      query: () => '/jobs/blacklist',
      providesTags: ['Jobs', 'HRContacts'],
    }),

    deleteBlacklistedCompany: builder.mutation<
      { success: boolean; message: string },
      { id: string }
    >({
      query: ({ id }) => ({
        url: `/jobs/blacklist?id=${encodeURIComponent(id)}`,
        method: 'DELETE',
      }),
      async onQueryStarted({ id }, { dispatch, queryFulfilled }) {
        const patchResult = dispatch(
          outreachApi.util.updateQueryData('getBlacklist', undefined, (draft) => {
            if (draft && Array.isArray(draft.blacklist)) {
              draft.blacklist = draft.blacklist.filter((b) => b._id !== id);
            }
          })
        );
        try {
          await queryFulfilled;
        } catch {
          patchResult.undo();
        }
      },
      invalidatesTags: ['Jobs', 'HRContacts', 'Activities'],
    }),
  }),
});

export const {
  useSendPhoneOutreachMutation,
  useUpdateSheetMutation,
  useManualAddContactMutation,
  useBlacklistJobCompanyMutation,
  useGetBlacklistQuery,
  useDeleteBlacklistedCompanyMutation,
} = outreachApi;
