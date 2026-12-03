import { baseApi } from './baseApi';

export interface FirebaseWebConfigPayload {
  apiKey: string;
  authDomain: string;
  projectId: string;
  messagingSenderId: string;
  appId: string;
  vapidKey: string;
}

export interface FcmDeviceRecord {
  _id: string;
  deviceLabel: string;
  tokenTail: string;
  lastUsedAt: string | null;
  createdAt: string | null;
}

export interface RunReportRecord {
  _id: string;
  reportId: string;
  processType: string;
  status: string;
  headline: string;
  filename: string;
  localUrl: string;
  publicUrl: string | null;
  createdAt: string | null;
}

export interface TunnelStatusPayload {
  server_ok: boolean;
  tunnel_alive: boolean;
  public_url: string | null;
  index_url?: string | null;
  local_index_url?: string | null;
  port: number;
  cloudflared_installed: boolean;
}

export interface NotificationsStatusResponse {
  success: boolean;
  fcmServiceAccountConfigured: boolean;
  webConfig: FirebaseWebConfigPayload | null;
  devices: FcmDeviceRecord[];
  recentReports: RunReportRecord[];
  tunnel: TunnelStatusPayload;
}

export const notificationsApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    getNotificationsStatus: builder.query<NotificationsStatusResponse, void>({
      query: () => '/notifications/fcm-token',
      providesTags: ['Notifications'],
    }),

    registerFcmToken: builder.mutation<
      { success: boolean; error?: string },
      { token: string; deviceLabel: string; userAgent?: string }
    >({
      query: (body) => ({
        url: '/notifications/fcm-token',
        method: 'POST',
        body,
      }),
      invalidatesTags: ['Notifications'],
    }),

    deleteFcmToken: builder.mutation<{ success: boolean; error?: string }, string>({
      query: (id) => ({
        url: `/notifications/fcm-token?id=${encodeURIComponent(id)}`,
        method: 'DELETE',
      }),
      invalidatesTags: ['Notifications'],
    }),

    createFcmPairLink: builder.mutation<
      { success: boolean; pairUrl: string; expiresAt: string; error?: string },
      void
    >({
      query: () => ({
        url: '/notifications/fcm-pair',
        method: 'POST',
      }),
    }),

    controlReportTunnel: builder.mutation<
      {
        success: boolean;
        server_ok?: boolean;
        public_url?: string | null;
        index_url?: string | null;
        local_index_url?: string | null;
        stopped?: boolean;
        error?: string;
      },
      { action: 'start' | 'stop' | 'status' }
    >({
      query: (body) => ({
        url: '/notifications/tunnel',
        method: 'POST',
        body,
      }),
      invalidatesTags: ['Notifications'],
    }),

    deleteRunReport: builder.mutation<{ success: boolean; deletedId?: string; error?: string }, string>({
      query: (id) => ({
        url: `/notifications/reports?id=${encodeURIComponent(id)}`,
        method: 'DELETE',
      }),
      invalidatesTags: ['Notifications'],
    }),

    clearRunReports: builder.mutation<
      { success: boolean; deletedCount?: number; filesRemoved?: number; error?: string },
      void
    >({
      query: () => ({
        url: '/notifications/reports?clearAll=true',
        method: 'DELETE',
      }),
      invalidatesTags: ['Notifications'],
    }),

    sendTestRunNotification: builder.mutation<
      {
        ok?: boolean;
        success?: boolean;
        urls?: { local_url?: string; public_url?: string | null; best_url?: string };
        telegram_sent?: boolean;
        fcm?: { configured?: boolean; sent?: number; failed?: number; reason?: string };
        error?: string;
      },
      void
    >({
      query: () => ({
        url: '/notifications/test',
        method: 'POST',
      }),
      invalidatesTags: ['Notifications'],
    }),
  }),
});

export const {
  useGetNotificationsStatusQuery,
  useRegisterFcmTokenMutation,
  useDeleteFcmTokenMutation,
  useCreateFcmPairLinkMutation,
  useControlReportTunnelMutation,
  useDeleteRunReportMutation,
  useClearRunReportsMutation,
  useSendTestRunNotificationMutation,
} = notificationsApi;
