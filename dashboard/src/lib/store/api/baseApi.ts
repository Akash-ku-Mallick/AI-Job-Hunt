import {
  createApi,
  fetchBaseQuery,
  BaseQueryFn,
  FetchArgs,
  FetchBaseQueryError
} from '@reduxjs/toolkit/query/react';
import { Mutex } from 'async-mutex';
import { setCredentials, logout } from '../slices/authSlice';

// Create a Mutex instance to guard token refresh against concurrent races
const mutex = new Mutex();

const baseQuery = fetchBaseQuery({
  baseUrl: '/api',
  prepareHeaders: (headers, { getState }) => {
    // Get token from Redux state or localStorage
    const state = getState() as any;
    const token = state?.auth?.accessToken || (typeof window !== 'undefined' ? localStorage.getItem('access_token') : null);

    if (token) {
      headers.set('Authorization', `Bearer ${token}`);
    }
    return headers;
  },
});

const baseQueryWithReauth: BaseQueryFn<
  string | FetchArgs,
  unknown,
  FetchBaseQueryError
> = async (args, api, extraOptions) => {
  // Wait until the mutex is available without locking it
  await mutex.waitForUnlock();
  let result = await baseQuery(args, api, extraOptions);

  if (result.error && result.error.status === 401) {
    // Check if the mutex is locked to avoid concurrent refresh requests
    if (!mutex.isLocked()) {
      const release = await mutex.acquire();
      try {
        const state = api.getState() as any;
        const currentRefreshToken =
          state?.auth?.refreshToken ||
          (typeof window !== 'undefined' ? localStorage.getItem('refresh_token') : null);

        const refreshResult = await baseQuery(
          {
            url: '/auth/refresh',
            method: 'POST',
            body: currentRefreshToken ? { refreshToken: currentRefreshToken } : {}
          },
          api,
          extraOptions
        );

        if (refreshResult.data) {
          const refreshData = refreshResult.data as any;
          // Store the fresh tokens in Redux auth slice
          api.dispatch(
            setCredentials({
              user: refreshData.user,
              tokens: refreshData.tokens
            })
          );
          // Retry the initial request with the refreshed token
          result = await baseQuery(args, api, extraOptions);
        } else {
          // Refresh failed or token is revoked; clear state
          api.dispatch(logout());
        }
      } finally {
        release();
      }
    } else {
      // Wait for the in-progress refresh to finish, then retry original request
      await mutex.waitForUnlock();
      result = await baseQuery(args, api, extraOptions);
    }
  }

  return result;
};

export const baseApi = createApi({
  reducerPath: 'api',
  baseQuery: baseQueryWithReauth,
  tagTypes: [
    'User',
    'Jobs',
    'HRContacts',
    'Activities',
    'Portals',
    'EmailConfig',
    'JdHistory',
    'Offers',
    'ReferralHistory',
    'AutomationStatus',
    'AutomationSettings',
    'AutomationQueue',
    'TailoredResume',
    'OutreachCampaigns',
    'OutreachProspects',
    'OutreachSources',
    'OutreachInbox',
    'OutreachAnalytics',
    'OutreachMailbox',
    'OutreachWorker',
    'JdOutreachConfig',
    'Agencies',
    'EmailThreads',
    'Analytics',
    'Admin',
    'SystemHealth',
    'AiModels',
    'AiPreferences',
    'EmailOAuth',
    'Notifications'
  ],
  endpoints: () => ({}),
});
