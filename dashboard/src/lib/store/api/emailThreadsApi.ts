import { baseApi } from './baseApi';
import type { SerializedEmailThread } from '@/app/lib/emailThreads';

export interface EmailThreadActionRequest {
  action: 'sync' | 'analyze';
  lookbackDays?: number;
  threadId?: string;
}

export interface EmailThreadActionResponse {
  success: boolean;
  processed?: number;
  silentFailedMarked?: number;
  status?: string;
  aiAnalysis?: SerializedEmailThread['aiAnalysis'];
  error?: string;
}

export const emailThreadsApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    runEmailThreadAction: builder.mutation<
      EmailThreadActionResponse,
      EmailThreadActionRequest
    >({
      query: (body) => ({
        url: '/email/threads',
        method: 'POST',
        body,
      }),
      invalidatesTags: [
        'EmailThreads',
        'Activities',
        'JdHistory',
        'Agencies',
        'Analytics',
      ],
    }),
  }),
});

export const { useRunEmailThreadActionMutation } = emailThreadsApi;
