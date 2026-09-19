import { baseApi } from './baseApi';

export interface JobItem {
  _id?: string;
  title?: string;
  Title?: string;
  company?: string;
  Company?: string;
  location?: string;
  Location?: string;
  contactEmail?: string;
  ContactEmail?: string;
  description?: string;
  Description?: string;
  folderName?: string;
  coverLetterText?: string;
  ReferenceURL?: string;
  ReferenceUrl?: string;
  url?: string;
  Status?: string;
  Score?: number;
  Source?: string;
  source?: string;
  DatePosted?: string;
  date_posted?: string;
  reasoning?: string;
  autoApplied?: boolean;
  Error?: string;
  sent_emails?: string[];
  outreach_history?: any[];
  updated_at?: string;
  created_at?: string;
}

export interface GetJobsParams {
  page?: number;
  pageSize?: number;
  limit?: number;
  search?: string;
  status?: string;
  source?: string;
  sortBy?: 'score' | 'date' | string;
  sortOrder?: 'asc' | 'desc' | string;
  dateField?: 'posted' | 'scraped' | string;
  dateType?: 'all' | 'exact' | 'range' | string;
  exactDate?: string;
  startDate?: string;
  endDate?: string;
}

export interface JobsResponse {
  jobs: JobItem[];
  total: number;
  page?: number;
  pageSize?: number;
  totalPages?: number;
  source?: string;
}

export const jobsApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    getJobs: builder.query<JobsResponse, GetJobsParams | void>({
      query: (params) => {
        if (!params) return '/jobs';
        const searchParams = new URLSearchParams();
        Object.entries(params).forEach(([key, value]) => {
          if (value !== undefined && value !== null && value !== '') {
            searchParams.set(key, String(value));
          }
        });
        const qs = searchParams.toString();
        return qs ? `/jobs?${qs}` : '/jobs';
      },
      providesTags: (result) =>
        result
          ? [
              ...result.jobs.map(({ _id, ReferenceURL }) => ({
                type: 'Jobs' as const,
                id: _id || ReferenceURL || 'LIST',
              })),
              { type: 'Jobs', id: 'LIST' },
            ]
          : [{ type: 'Jobs', id: 'LIST' }],
    }),

    deleteJob: builder.mutation<
      { success: boolean; message: string; deletedCount?: number },
      { id?: string; refUrl?: string }
    >({
      query: ({ id, refUrl }) => {
        const params = new URLSearchParams();
        if (id) params.set('id', id);
        if (refUrl) params.set('refUrl', refUrl);
        return {
          url: `/jobs?${params.toString()}`,
          method: 'DELETE',
        };
      },
      async onQueryStarted({ id, refUrl }, { dispatch, queryFulfilled }) {
        const patchResult = dispatch(
          jobsApi.util.updateQueryData('getJobs', undefined, (draft) => {
            if (draft && draft.jobs) {
              draft.jobs = draft.jobs.filter((j) => {
                if (id && j._id === id) return false;
                if (refUrl && (j.ReferenceURL === refUrl || j.url === refUrl)) return false;
                return true;
              });
              draft.total = Math.max(0, draft.jobs.length);
            }
          })
        );
        try {
          await queryFulfilled;
        } catch {
          patchResult.undo();
        }
      },
      invalidatesTags: [{ type: 'Jobs', id: 'LIST' }, 'Activities'],
    }),

    rerunJob: builder.mutation<
      { success: boolean; message: string },
      { referenceUrl: string }
    >({
      query: (body) => ({
        url: '/pipeline/rerun-job',
        method: 'POST',
        body,
      }),
      invalidatesTags: [{ type: 'Jobs', id: 'LIST' }, 'Activities'],
    }),

    updateJobs: builder.mutation<{ success: boolean; message?: string }, any[]>({
      query: (body) => ({
        url: '/jobs',
        method: 'POST',
        body,
      }),
      invalidatesTags: [{ type: 'Jobs', id: 'LIST' }, 'Activities'],
    }),
  }),
});

export const {
  useGetJobsQuery,
  useDeleteJobMutation,
  useRerunJobMutation,
  useUpdateJobsMutation,
} = jobsApi;
