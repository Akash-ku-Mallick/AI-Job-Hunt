import { baseApi } from './baseApi';

export interface ScraperStatusResponse {
  isRunning: boolean;
  status: string;
  progress?: number;
  message?: string;
  countScraped?: number;
}

export const scraperApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    getScraperStatus: builder.query<ScraperStatusResponse, void>({
      query: () => '/scraper/status',
      providesTags: ['Activities'],
    }),

    startScraper: builder.mutation<
      { success: boolean; message: string },
      { portalId?: string; keyword?: string; location?: string } | void
    >({
      query: (body) => ({
        url: '/scraper/start',
        method: 'POST',
        body: body || {},
      }),
      invalidatesTags: ['Activities', 'Jobs'],
    }),

    stopScraper: builder.mutation<{ success: boolean; message: string }, void>({
      query: () => ({
        url: '/pipeline/stop',
        method: 'POST',
      }),
      invalidatesTags: ['Activities'],
    }),
  }),
});

export const {
  useGetScraperStatusQuery,
  useStartScraperMutation,
  useStopScraperMutation,
} = scraperApi;
