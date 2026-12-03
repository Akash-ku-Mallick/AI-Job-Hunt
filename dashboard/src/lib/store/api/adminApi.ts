import { baseApi } from './baseApi';

export interface AdminUsersQueryParams {
  page?: number;
  limit?: number;
  search?: string;
  role?: string;
}

export interface AdminOverviewData {
  users: {
    totalUsers: number;
    activeUsers: number;
    newUsersWindow: number;
    dau: number;
    wau: number;
    mau: number;
    stickiness: number;
  };
  platformHealth: {
    successRate: number;
    succeeded: number;
    trackedThreads: number;
    deliveryRate: number;
    bounced: number;
    silentFailed: number;
    workerOnline: boolean;
    totalJobs: number;
  };
  activationFunnel?: { stage: string; count: number }[];
  featureAdoption?: { feature: string; users: number; pct: number }[];
  recentSignups?: {
    _id: string;
    name: string;
    email: string;
    userType: string;
    isActive: boolean;
    createdAt?: string;
  }[];
}

export interface AdminBehaviorData {
  aiDraftBehavior: {
    verbatimAcceptanceRate: number | null;
    editedDrafts: number;
    totalDrafts: number;
  };
  routeEngagement: {
    route: string;
    views: number;
    uniqueUsers: number;
    avgDwellSec?: number;
  }[];
  frictionSignals: { count: number; [key: string]: unknown }[];
  rejectionReasons: { reason: string; kind: string; count?: number }[];
  failureRecovery: {
    status: string;
    followedUp: number;
    total: number;
    recoveryRate: number;
  }[];
  automationRunHealth: { status: string; count: number }[];
}

export interface AdminSystemData {
  worker?: {
    online: boolean;
    pid: number;
    version: string;
    activeUsersCount: number;
    updatedAt?: string;
  } | null;
  suppressions?: { scope: string; category: string; count: number }[];
  auditLogs?: {
    _id: string;
    timestamp: string;
    actorEmail: string;
    action: string;
    details?: Record<string, unknown>;
  }[];
}

export interface AdminMarketSentimentSnapshot {
  _id?: string;
  generatedAt: string;
  periodDays: number;
  indices: {
    marketResponsivenessScore?: number;
    humanReplyRate?: number;
    positiveConversionRate?: number;
    silentFailureRate?: number;
    medianReplyLatencyHours?: number | null;
    policyLockdownRate?: number;
    ghostSpamSaturationRate?: number;
    avgThreadScore?: number | null;
  };
  privacy: {
    activeCohortUsers?: number;
    consentedUsers?: number;
    kThreshold?: number;
    kAnonymousSatisfied?: boolean;
  };
  aiDigest: {
    marketMood?: string;
    headline?: string;
    keySignals?: string[];
  };
  gatekeeping: {
    externalMailBlockedDomains?: number;
    totalDomainsTracked?: number;
  };
  supply: {
    gccVsDomestic?: { gccJobs?: number; domesticJobs?: number };
    roleFamilies: { role: string; jobCount: number }[];
    workModes: Record<string, number>;
    rejectionThemes: { reason: string; count: number }[];
  };
  demand: {
    outcomes: { outcome: string; count: number }[];
  };
}

export interface AdminUserSummary {
  _id: string;
  name?: string;
  email: string;
  userType: string;
  isActive: boolean;
  createdAt?: string;
  loginCount?: number;
  lastLoginAt?: string;
  lastActiveAt?: string;
  hasResume?: boolean;
  hasEmailConfig?: boolean;
  automationEnabled?: boolean;
  [key: string]: unknown;
}

export interface AdminUsersListData {
  users: AdminUserSummary[];
  total: number;
  totalPages: number;
}

export interface AdminUserDetailData {
  user: AdminUserSummary;
  threadsByStatus?: { status: string; count: number; avgScore: number | null }[];
  activeSessions?: {
    _id: string;
    userAgent: string;
    ipAddress: string;
    createdAt: string;
  }[];
}

export const adminApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    getAdminOverview: builder.query<{ success: boolean; data: AdminOverviewData }, number | void>({
      query: (days = 30) => `/admin/overview?days=${days}`,
      providesTags: ['Admin'],
    }),

    getAdminBehavior: builder.query<{ success: boolean; data: AdminBehaviorData }, number | void>({
      query: (days = 14) => `/admin/behavior?days=${days}`,
      providesTags: ['Admin'],
    }),

    getAdminSystem: builder.query<{ success: boolean; data: AdminSystemData }, void>({
      query: () => '/admin/system',
      providesTags: ['Admin'],
    }),

    getAdminMarketSentiment: builder.query<
      {
        success: boolean;
        snapshot: AdminMarketSentimentSnapshot;
        history?: AdminMarketSentimentSnapshot[];
      },
      number | void
    >({
      query: (days = 30) => `/admin/market-sentiment?days=${days}`,
      providesTags: ['Admin'],
    }),

    saveAdminMarketSentiment: builder.mutation<
      { success: boolean; snapshot: AdminMarketSentimentSnapshot; error?: string },
      { days: number }
    >({
      query: (body) => ({
        url: '/admin/market-sentiment',
        method: 'POST',
        body,
      }),
      invalidatesTags: ['Admin'],
    }),

    getAdminUsers: builder.query<{ success: boolean; data: AdminUsersListData }, AdminUsersQueryParams>({
      query: (params) => {
        const qs = new URLSearchParams({
          page: String(params.page ?? 1),
          limit: String(params.limit ?? 20),
          search: params.search ?? '',
          role: params.role ?? '',
        });
        return `/admin/users?${qs.toString()}`;
      },
      providesTags: ['Admin'],
    }),

    getAdminUserById: builder.query<{ success: boolean; data: AdminUserDetailData }, string>({
      query: (id) => `/admin/users/${encodeURIComponent(id)}`,
      providesTags: (_res, _err, id) => ['Admin', { type: 'Admin', id }],
    }),

    updateAdminUser: builder.mutation<
      { success: boolean; data?: AdminUserDetailData; error?: string },
      { id: string; patch: { isActive?: boolean; userType?: string; revokeSessions?: boolean } }
    >({
      query: ({ id, patch }) => ({
        url: `/admin/users/${encodeURIComponent(id)}`,
        method: 'PATCH',
        body: patch,
      }),
      invalidatesTags: (_res, _err, { id }) => ['Admin', { type: 'Admin', id }],
    }),
  }),
});

export const {
  useGetAdminOverviewQuery,
  useGetAdminBehaviorQuery,
  useGetAdminSystemQuery,
  useGetAdminMarketSentimentQuery,
  useSaveAdminMarketSentimentMutation,
  useGetAdminUsersQuery,
  useGetAdminUserByIdQuery,
  useUpdateAdminUserMutation,
} = adminApi;
