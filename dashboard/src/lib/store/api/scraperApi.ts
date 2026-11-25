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
      async onCacheEntryAdded(arg, { updateCachedData, cacheDataLoaded, cacheEntryRemoved }) {
        if (typeof window === 'undefined') return;
        let eventSource: EventSource | null = null;
        try {
          await cacheDataLoaded;
          eventSource = new EventSource('/api/scraper/events');
          eventSource.onmessage = (event) => {
            try {
              const data = JSON.parse(event.data);
              updateCachedData((draft: any) => {
                if (data.status) draft.status = data.status;
                if (data.logs !== undefined) draft.logs = data.logs;
              });
            } catch (err) {
              console.error('Error parsing SSE scraper event:', err);
            }
          };
        } catch {
          // SSE fallback
        }
        await cacheEntryRemoved;
        if (eventSource) {
          eventSource.close();
        }
      },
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
        url: '/scraper/start',
        method: 'DELETE',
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
