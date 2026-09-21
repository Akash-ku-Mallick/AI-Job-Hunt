import { baseApi } from './baseApi';

export interface PipelineStatusResponse {
  isRunning: boolean;
  status: string;
  progress?: number;
  message?: string;
  logs?: string[] | string;
  activeStep?: string;
  sources?: string[];
  exitCode?: number | null;
}

export const pipelineApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    getPipelineStatus: builder.query<PipelineStatusResponse, void>({
      query: () => '/pipeline/status',
      providesTags: ['Activities'],
      async onCacheEntryAdded(arg, { updateCachedData, cacheDataLoaded, cacheEntryRemoved }) {
        if (typeof window === 'undefined') return;
        let eventSource: EventSource | null = null;
        try {
          await cacheDataLoaded;
          eventSource = new EventSource('/api/pipeline/events');
          eventSource.onmessage = (event) => {
            try {
              const data = JSON.parse(event.data);
              updateCachedData((draft) => {
                if (data.status) draft.status = data.status;
                if (data.logs !== undefined) draft.logs = data.logs;
                if (data.sources) draft.sources = data.sources;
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
