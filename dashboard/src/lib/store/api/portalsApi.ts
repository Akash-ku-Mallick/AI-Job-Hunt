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
  }),
});

export const {
  useGetPortalsQuery,
  useUpdatePortalMutation,
  useBulkUpdatePortalsMutation,
} = portalsApi;
