import { baseApi } from './baseApi';

export interface PipelineStatusResponse {
  isRunning: boolean;
  status: string;
  progress?: number;
  message?: string;
  logs?: string[];
  activeStep?: string;
}

export const pipelineApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    getPipelineStatus: builder.query<PipelineStatusResponse, void>({
      query: () => '/pipeline/status',
      providesTags: ['Activities'],
    }),

    startPipeline: builder.mutation<
      { success: boolean; message: string },
      { config?: any } | void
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
