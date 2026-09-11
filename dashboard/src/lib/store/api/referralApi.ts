import { baseApi } from './baseApi';

export interface RefereeProfile {
  name: string;
  headline: string;
  company?: string;
  scrapedEmail?: string;
  recentPostsSummary?: string;
}

export interface ReferralFlowPolicy {
  flowType: 'candidate_apply_required' | 'referee_portal_submission';
  explanation: string;
  candidateShareLink?: string;
}

export interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
}

export interface OutreachLog {
  channel: string;
  to: string;
  subject?: string;
  body: string;
  sentAt: string;
}

export interface ReferralRecord {
  _id: string;
  jobTitle: string;
  company: string;
  normalized_company: string;
  jdText?: string;
  jdUrl?: string;
  refereeUrls: string[];
  refereeProfile?: RefereeProfile;
  referralFlow: ReferralFlowPolicy;
  currentPitch: string;
  chatHistory: ChatMessage[];
  suggestedPrompts?: string[];
  status: 'Scrapped' | 'Reached' | 'Followed Back';
  outreach_history: OutreachLog[];
  createdAt: string;
  updatedAt: string;
}

export interface ReferralStreamStep {
  step?: number;
  label?: string;
  progress?: number;
  status?: string;
}

export const referralApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    getReferralHistory: builder.query<{ success: boolean; count: number; referrals: ReferralRecord[] }, void>({
      query: () => '/referral/history',
      providesTags: ['ReferralHistory'],
    }),

    getReferralById: builder.query<{ success: boolean; referral: ReferralRecord }, string>({
      query: (id) => `/referral/${id}`,
      providesTags: (result, error, id) => [{ type: 'ReferralHistory', id }],
    }),

    analyzeReferral: builder.mutation<
      { success: boolean; id: string; data: ReferralRecord },
      { jdText?: string; jdUrl?: string; refereeUrls?: string[]; customPrompt?: string }
    >({
      query: (body) => ({
        url: '/referral/analyze',
        method: 'POST',
        body,
      }),
      invalidatesTags: ['ReferralHistory', 'Activities'],
    }),

    getReferralStream: builder.query<ReferralStreamStep, void>({
      query: () => '/referral/events',
      async onCacheEntryAdded(arg, { updateCachedData, cacheDataLoaded, cacheEntryRemoved }) {
        if (typeof window === 'undefined') return;
        let eventSource: EventSource | null = null;
        try {
          await cacheDataLoaded;
          eventSource = new EventSource('/api/referral/events');
          eventSource.onmessage = (event) => {
            try {
              const data = JSON.parse(event.data);
              updateCachedData((draft) => {
                if (data.step !== undefined) draft.step = data.step;
                if (data.label) draft.label = data.label;
                if (data.progress !== undefined) draft.progress = data.progress;
                if (data.status) draft.status = data.status;
              });
            } catch (err) {
              console.error('Error parsing SSE event:', err);
            }
          };
        } catch {}
        await cacheEntryRemoved;
        if (eventSource) eventSource.close();
      },
    }),

    refineReferralPrompt: builder.mutation<
      { success: boolean; referral: ReferralRecord; assistantResponse: string; revisedPitch: string },
      { id: string; prompt: string }
    >({
      query: ({ id, prompt }) => ({
        url: `/referral/${id}/refine`,
        method: 'POST',
        body: { prompt },
      }),
      invalidatesTags: (result, error, { id }) => [{ type: 'ReferralHistory', id }],
    }),

    recordReferralOutreach: builder.mutation<
      { success: boolean; referral: ReferralRecord; message: string },
      { id: string; channel?: string; to?: string; subject?: string; body?: string; status?: string }
    >({
      query: ({ id, ...body }) => ({
        url: `/referral/${id}/outreach`,
        method: 'POST',
        body,
      }),
      invalidatesTags: ['ReferralHistory'],
    }),
  }),
});

export const {
  useGetReferralHistoryQuery,
  useGetReferralByIdQuery,
  useAnalyzeReferralMutation,
  useGetReferralStreamQuery,
  useRefineReferralPromptMutation,
  useRecordReferralOutreachMutation,
} = referralApi;
