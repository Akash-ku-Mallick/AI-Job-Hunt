import { baseApi } from './baseApi';

export interface PortalItem {
  _id: string;
  portal_id: string;
  index_num: number;
  name: string;
  url: string;
  domain: string;
  category: string;
  ats_type: string;
  automation_status: string;
  user_status: string;
  auth_type?: string;
  oauth_provider?: string;
  oauth_available?: boolean;
  oauth_options?: string[];
  email_used?: string;
  username?: string;
  password?: string;
  notes?: string;
  signed_up_at?: string | null;
  updated_at?: string;
}

export interface PortalsResponse {
  portals: PortalItem[];
  stats: {
    total_portals: number;
    signed_up_count: number;
    automated_count: number;
    pending_count: number;
    category_counts: Record<string, number>;
  };
}

export interface BotLogDoc {
  portal_id: string;
  company_name: string;
  status: 'RUNNING' | 'SUCCESS' | 'FAILED' | 'NEEDS_MANUAL';
  logs: string[];
  started_at?: string;
  updated_at?: string;
}

export interface UpdatePortalRequest {
  portal_id: string;
  user_status: string;
  email_used?: string;
  username?: string;
  password?: string;
  notes?: string;
  auth_type?: string;
  oauth_provider?: string;
}

export const portalsApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    getPortals: builder.query<
      PortalsResponse,
      { search?: string; category?: string; user_status?: string; automation_status?: string } | void
    >({
      query: (params) => {
        const queryParams = new URLSearchParams();
        if (params?.search) queryParams.set('search', params.search);
        if (params?.category) queryParams.set('category', params.category);
        if (params?.user_status) queryParams.set('user_status', params.user_status);
        if (params?.automation_status) queryParams.set('automation_status', params.automation_status);
        const qStr = queryParams.toString();
        return `/portals${qStr ? `?${qStr}` : ''}`;
      },
      providesTags: ['Portals'],
    }),

    updatePortal: builder.mutation<
      { success: boolean; message: string; integration: any },
      UpdatePortalRequest
    >({
      query: (body) => ({
        url: '/portals',
        method: 'POST',
        body,
      }),
      async onQueryStarted(body, { dispatch, queryFulfilled }) {
        const patchResult = dispatch(
          portalsApi.util.updateQueryData('getPortals', undefined, (draft) => {
            if (draft && Array.isArray(draft.portals)) {
              const target = draft.portals.find((p) => p.portal_id === body.portal_id);
              if (target) {
                if (body.user_status) target.user_status = body.user_status;
                if (body.email_used !== undefined) target.email_used = body.email_used;
                if (body.notes !== undefined) target.notes = body.notes;
              }
            }
          })
        );
        try {
          await queryFulfilled;
        } catch {
          patchResult.undo();
        }
      },
      invalidatesTags: ['Portals', 'Activities'],
    }),

    bulkUpdatePortals: builder.mutation<
      { success: boolean; updatedCount: number },
      { portal_ids: string[]; user_status: string; notes?: string }
    >({
      query: (body) => ({
        url: '/portals/bulk',
        method: 'POST',
        body,
      }),
      async onQueryStarted(body, { dispatch, queryFulfilled }) {
        const patchResult = dispatch(
          portalsApi.util.updateQueryData('getPortals', undefined, (draft) => {
            if (draft && Array.isArray(draft.portals)) {
              const idSet = new Set(body.portal_ids);
              draft.portals.forEach((p) => {
                if (idSet.has(p.portal_id)) {
                  if (body.user_status) p.user_status = body.user_status;
                  if (body.notes !== undefined) p.notes = body.notes;
                }
              });
            }
          })
        );
        try {
          await queryFulfilled;
        } catch {
          patchResult.undo();
        }
      },
      invalidatesTags: ['Portals', 'Activities'],
    }),

    getAutoSignupStatus: builder.query<{ success: boolean; log?: BotLogDoc; error?: string }, string>({
      query: (portalId) => `/portals/auto-signup?portal_id=${encodeURIComponent(portalId)}`,
    }),

    triggerAutoSignup: builder.mutation<
      { success: boolean; error?: string },
      { portal_id: string; engine: string }
    >({
      query: (body) => ({
        url: '/portals/auto-signup',
        method: 'POST',
        body,
      }),
      invalidatesTags: ['Portals', 'Activities'],
    }),

    portalBrowserAct: builder.mutation<
      { success: boolean; oauth_options?: string[]; last_ats_url?: string; error?: string },
      {
        action: 'detect' | 'open' | 'record_oauth';
        portal_id: string;
        provider?: string;
        url?: string;
        email?: string;
        notes?: string;
      }
    >({
      query: (body) => ({
        url: '/portals/browser-act',
        method: 'POST',
        body,
      }),
      invalidatesTags: (_res, _err, arg) =>
        arg.action === 'record_oauth' ? ['Portals', 'Activities'] : [],
    }),
  }),
});

export const {
  useGetPortalsQuery,
  useUpdatePortalMutation,
  useBulkUpdatePortalsMutation,
  useGetAutoSignupStatusQuery,
  useLazyGetAutoSignupStatusQuery,
  useTriggerAutoSignupMutation,
  usePortalBrowserActMutation,
} = portalsApi;
