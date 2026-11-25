import { baseApi } from './baseApi';
import { JobStatus } from '@/types/jobStatus';
import type { FinderResult } from './hrFinderApi';
export { JobStatus } from '@/types/jobStatus';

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
  Status?: JobStatus | string;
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
  isDeleted?: boolean;
  deletedAt?: string;
  deletionReason?: string;
  subReason?: string;
  customFeedbackNote?: string;
  restoredAt?: string;
  /** the latest Recruiter Finder result, saved by the finder (jobs.recruiterFinder) */
  recruiterFinder?: FinderResult | null;
}

export interface GetJobsParams {
  page?: number;
  pageSize?: number;
  limit?: number;
  search?: string;
  status?: string;
  source?: string;
  sortBy?: 'score' | 'date' | 'deletedAt' | string;
  sortOrder?: 'asc' | 'desc' | string;
  dateField?: 'posted' | 'scraped' | string;
  dateType?: 'all' | 'exact' | 'range' | string;
  exactDate?: string;
  startDate?: string;
  endDate?: string;
  deleted?: boolean | string;
  isDeleted?: boolean | string;
  deletionReason?: string;
  subReason?: string;
}

export interface CleanUpJobsParams {
  dateRange: 'all' | 'range';
  startDate?: string;
  endDate?: string;
  dateField?: 'scraped' | 'posted';
  deleteType: 'soft' | 'permanent';
  permanentScope?: 'active_only' | 'all_including_archived';
  target?: 'unprocessed' | 'all';
}

export interface JobStatsResponse {
  success: boolean;
  stats: {
    offersCount: number;
    totalJobs: number;
    autoAppliedJobs: number;
    outreachSentJobs: number;
    filteredReadyJobs: number;
    archivedCount: number;
  };
  source?: string;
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

    getJobStats: builder.query<JobStatsResponse, void>({
      query: () => '/jobs/stats',
      providesTags: [{ type: 'Jobs', id: 'STATS' }],
    }),

    getDeletedJobs: builder.query<JobsResponse, GetJobsParams | void>({
      query: (params) => {
        if (!params) return '/jobs/deleted';
        const searchParams = new URLSearchParams();
        Object.entries(params).forEach(([key, value]) => {
          if (value !== undefined && value !== null && value !== '') {
            searchParams.set(key, String(value));
          }
        });
        const qs = searchParams.toString();
        return qs ? `/jobs/deleted?${qs}` : '/jobs/deleted';
      },
      providesTags: [{ type: 'Jobs', id: 'LIST' }],
    }),

    deleteJob: builder.mutation<
      { success: boolean; message: string; modifiedCount?: number; jobId?: string; deleteType?: string },
      { id?: string; refUrl?: string; reason?: string; subReason?: string; customNote?: string; permanent?: boolean }
    >({
      query: ({ id, refUrl, reason, subReason, customNote, permanent }) => {
        const params = new URLSearchParams();
        if (id) params.set('id', id);
        if (refUrl) params.set('refUrl', refUrl);
        if (reason) params.set('reason', reason);
        if (subReason) params.set('subReason', subReason);
        if (customNote) params.set('customNote', customNote);
        if (permanent) params.set('permanent', 'true');
        return {
          url: `/jobs?${params.toString()}`,
          method: 'DELETE',
          body: { reason, subReason, customNote, permanent }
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
      invalidatesTags: [{ type: 'Jobs', id: 'LIST' }, { type: 'Jobs', id: 'STATS' }, 'Activities'],
    }),

    restoreJob: builder.mutation<
      { success: boolean; message: string; jobId?: string },
      { id?: string; refUrl?: string }
    >({
      query: ({ id, refUrl }) => {
        const params = new URLSearchParams();
        if (id) params.set('id', id);
        if (refUrl) params.set('refUrl', refUrl);
        params.set('action', 'restore');
        return {
          url: `/jobs?${params.toString()}`,
          method: 'PATCH',
        };
      },
      invalidatesTags: [{ type: 'Jobs', id: 'LIST' }, { type: 'Jobs', id: 'STATS' }, 'Activities'],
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
      invalidatesTags: [{ type: 'Jobs', id: 'LIST' }, { type: 'Jobs', id: 'STATS' }, 'Activities'],
    }),

    updateJobs: builder.mutation<{ success: boolean; message?: string }, any[]>({
      query: (body) => ({
        url: '/jobs',
        method: 'POST',
        body,
      }),
      invalidatesTags: [{ type: 'Jobs', id: 'LIST' }, { type: 'Jobs', id: 'STATS' }, 'Activities'],
    }),

    cleanUpJobs: builder.mutation<
      { success: boolean; message: string; count: number; deleteType: string },
      CleanUpJobsParams
    >({
      query: (body) => ({
        url: '/jobs/clean-up',
        method: 'DELETE',
        body,
      }),
      invalidatesTags: [{ type: 'Jobs', id: 'LIST' }, { type: 'Jobs', id: 'STATS' }, 'Activities'],
    }),
  }),
});

export const {
  useGetJobsQuery,
  useGetJobStatsQuery,
  useGetDeletedJobsQuery,
  useDeleteJobMutation,
  useRestoreJobMutation,
  useRerunJobMutation,
  useUpdateJobsMutation,
  useCleanUpJobsMutation,
} = jobsApi;
