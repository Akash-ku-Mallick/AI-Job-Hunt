import { baseApi } from './baseApi';
import type { PipelineWorkerEvent } from '@/lib/pipeline/types';

export interface PipelineStatusResponse {
  isRunning: boolean;
  status: string;
  progress?: number;
  message?: string;
  logs?: string[] | string;
  events?: PipelineWorkerEvent[];
  activeStep?: string;
  sources?: string[];
  exitCode?: number | null;
  /** Providers that need a manual re-login on the scraping PC (e.g. ["linkedin"]). */
  authRequired?: string[];
  authMessage?: string | null;
}

export const pipelineApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    getPipelineStatus: builder.query<PipelineStatusResponse, void>({
      query: () => '/pipeline/status',
      providesTags: ['Activities'],
      async onCacheEntryAdded(arg, { updateCachedData, cacheDataLoaded, cacheEntryRemoved, dispatch }) {
        if (typeof window === 'undefined') return;
        let eventSource: EventSource | null = null;
        let lastStatus: string | undefined;
        try {
          const { data: initial } = await cacheDataLoaded;
          lastStatus = initial?.status;
          eventSource = new EventSource('/api/pipeline/events');
          eventSource.onmessage = (event) => {
            try {
              const data = JSON.parse(event.data);
              // A run just finished: reload the job list so new records show without a page refresh
              if (data.status && lastStatus === 'Running' && data.status !== 'Running') {
                dispatch(baseApi.util.invalidateTags(['Jobs']));
              }
              if (data.status) lastStatus = data.status;
              updateCachedData((draft) => {
                if (data.status) draft.status = data.status;
                if (data.logs !== undefined) draft.logs = data.logs;
                if (Array.isArray(data.events)) draft.events = data.events;
                if (data.sources) draft.sources = data.sources;
                if (Array.isArray(data.authRequired)) {
                  draft.authRequired = data.authRequired;
                  draft.authMessage = data.authMessage ?? null;
                }
              });
            } catch (err) {
              console.error('Error parsing SSE pipeline event:', err);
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

    startPipeline: builder.mutation<
      { success: boolean; message: string; pid?: number },
      { config?: any; autoApply?: boolean; clearData?: boolean; sources?: string[]; workers?: number } | void
    >({
      query: (body) => ({
        url: '/pipeline/start',
        method: 'POST',
        body: body || {},
      }),
      invalidatesTags: ['Activities', 'Jobs'],
    }),

    pausePipeline: builder.mutation<{ success: boolean; message: string }, void>({
      query: () => ({
        url: '/pipeline/pause',
        method: 'POST',
      }),
      invalidatesTags: ['Activities'],
    }),

    resumePipeline: builder.mutation<{ success: boolean; message: string }, void>({
      query: () => ({
        url: '/pipeline/resume',
        method: 'POST',
      }),
      invalidatesTags: ['Activities'],
    }),
  }),
});

export const {
  useGetPipelineStatusQuery,
  useStartPipelineMutation,
  usePausePipelineMutation,
  useResumePipelineMutation,
} = pipelineApi;
