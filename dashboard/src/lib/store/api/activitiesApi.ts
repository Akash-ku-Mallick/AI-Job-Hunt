import { baseApi } from './baseApi';
import type { SerializedEmailThread } from '@/app/lib/emailThreads';

export interface ActivityItem {
  _id: string;
  type: string;
  title: string;
  description: string;
  status?: string;
  tags?: string[];
  metadata?: Record<string, any>;
  emailThread?: SerializedEmailThread | null;
  color?: string;
  timestamp: string;
  date_str: string;
}

export interface ActivitiesResponse {
  activities: ActivityItem[];
  activitiesByDate: Record<string, ActivityItem[]>;
  total: number;
  jobsScrapedFallbackCount?: number;
}

export const activitiesApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    getActivities: builder.query<
      ActivitiesResponse,
      { date?: string; month?: string } | void
    >({
      query: (params) => {
        const queryParams = new URLSearchParams();
        if (params?.date) queryParams.set('date', params.date);
        if (params?.month) queryParams.set('month', params.month);
        const qStr = queryParams.toString();
        return `/activities${qStr ? `?${qStr}` : ''}`;
      },
      providesTags: ['Activities'],
    }),

    searchActivities: builder.query<{ activities: ActivityItem[] }, string>({
      query: (term) => `/activities/search?q=${encodeURIComponent(term)}`,
      providesTags: ['Activities'],
    }),

    getActivitySuggestions: builder.query<{ suggestions: any[] }, string>({
      query: (term) => `/activities/suggestions?q=${encodeURIComponent(term)}`,
      providesTags: ['Activities'],
    }),
  }),
});

export const {
  useGetActivitiesQuery,
  useSearchActivitiesQuery,
  useGetActivitySuggestionsQuery,
  useLazyGetActivitySuggestionsQuery,
  useLazySearchActivitiesQuery,
} = activitiesApi;
