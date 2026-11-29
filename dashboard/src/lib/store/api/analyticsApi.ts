import { baseApi } from './baseApi';
import type { QualifiedLead } from '@/components/analytics/UntouchedLeadsQueue';
import type {
  AiQualityAnalyticsResponse,
  CompanyAnalyticsResponse,
  EfficiencyAnalyticsResponse,
  OverviewAnalyticsResponse,
  PortalAnalyticsResponse,
  RecruiterAnalyticsResponse,
  UserActivityAnalyticsResponse,
} from '@/lib/analytics/aggregations';

export interface AnalyticsRangeParams {
  range: string;
  startDate?: string;
  endDate?: string;
}

export interface AnalyticsQueueQueryParams {
  source?: string;
  search?: string;
  hasEmail?: string;
  sort?: string;
  page?: number;
  limit?: number;
}

export interface AnalyticsQueueActionRequest {
  action: 'mark_outreach' | 'dismiss';
  jobId?: string;
  jobIds?: string[];
  recipientEmail?: string;
  reason?: string;
}

export interface TelemetryEventItem {
  event: string;
  route: string;
  durationMs?: number;
}

function buildRangeQuery(endpoint: string, params: AnalyticsRangeParams): string {
  const qs = new URLSearchParams({ range: params.range });
  if (params.range === 'custom' && params.startDate && params.endDate) {
    qs.set('startDate', params.startDate);
    qs.set('endDate', params.endDate);
  }
  return `${endpoint}?${qs.toString()}`;
}

export const analyticsApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    getOverviewAnalytics: builder.query<
      { success: boolean; data?: OverviewAnalyticsResponse; error?: string },
      AnalyticsRangeParams
    >({
      query: (params) => buildRangeQuery('/analytics/overview', params),
      providesTags: ['Analytics'],
    }),

    getAiQualityAnalytics: builder.query<
      { success: boolean; data?: AiQualityAnalyticsResponse; error?: string },
      AnalyticsRangeParams
    >({
      query: (params) => buildRangeQuery('/analytics/ai-quality', params),
      providesTags: ['Analytics'],
    }),

    getCompanyAnalytics: builder.query<
      { success: boolean; data?: CompanyAnalyticsResponse; error?: string },
      AnalyticsRangeParams
    >({
      query: (params) => buildRangeQuery('/analytics/companies', params),
      providesTags: ['Analytics', 'Jobs'],
    }),

    getEfficiencyAnalytics: builder.query<
      { success: boolean; data?: EfficiencyAnalyticsResponse; error?: string },
      AnalyticsRangeParams
    >({
      query: (params) => buildRangeQuery('/analytics/efficiency', params),
      providesTags: ['Analytics'],
    }),

    getPortalAnalytics: builder.query<
      { success: boolean; data?: PortalAnalyticsResponse; error?: string },
      AnalyticsRangeParams
    >({
      query: (params) => buildRangeQuery('/analytics/portals', params),
      providesTags: ['Analytics'],
    }),

    getRecruiterAnalytics: builder.query<
      { success: boolean; data?: RecruiterAnalyticsResponse; error?: string },
      AnalyticsRangeParams
    >({
      query: (params) => buildRangeQuery('/analytics/recruiters', params),
      providesTags: ['Analytics', 'EmailThreads'],
    }),

    getUserActivityAnalytics: builder.query<
      { success: boolean; data?: UserActivityAnalyticsResponse; error?: string },
      AnalyticsRangeParams
    >({
      query: (params) => buildRangeQuery('/analytics/activity', params),
      providesTags: ['Analytics', 'Activities'],
    }),

    getAnalyticsQueue: builder.query<
      {
        success: boolean;
        data?: {
          jobs: QualifiedLead[];
          stats: {
            totalUntouched: number;
            withDirectEmail: number;
            needsContact: number;
          };
          totalPages: number;
        };
      },
      AnalyticsQueueQueryParams
    >({
      query: (params) => {
        const qs = new URLSearchParams();
        if (params.source && params.source !== 'all') qs.set('source', params.source);
        if (params.search?.trim()) qs.set('search', params.search.trim());
        if (params.hasEmail && params.hasEmail !== 'all') qs.set('hasEmail', params.hasEmail);
        if (params.sort) qs.set('sort', params.sort);
        if (params.page) qs.set('page', String(params.page));
        qs.set('limit', String(params.limit ?? 25));
        return `/analytics/queue?${qs.toString()}`;
      },
      providesTags: ['Analytics', 'Jobs'],
    }),

    mutateAnalyticsQueue: builder.mutation<
      { success: boolean; error?: string },
      AnalyticsQueueActionRequest
    >({
      query: (body) => ({
        url: '/analytics/queue',
        method: 'POST',
        body,
      }),
      invalidatesTags: ['Analytics', 'Jobs', 'Activities'],
    }),

    trackTelemetryEvents: builder.mutation<
      { success?: boolean },
      { events: TelemetryEventItem[] }
    >({
      query: (body) => ({
        url: '/telemetry/event',
        method: 'POST',
        body,
      }),
    }),
  }),
});

export const {
  useGetOverviewAnalyticsQuery,
  useGetAiQualityAnalyticsQuery,
  useGetCompanyAnalyticsQuery,
  useGetEfficiencyAnalyticsQuery,
  useGetPortalAnalyticsQuery,
  useGetRecruiterAnalyticsQuery,
  useGetUserActivityAnalyticsQuery,
  useGetAnalyticsQueueQuery,
  useMutateAnalyticsQueueMutation,
  useTrackTelemetryEventsMutation,
} = analyticsApi;
