import { baseApi } from './baseApi';
import { setCredentials, logout } from '../slices/authSlice';
import { IUserSanitized } from '@/app/lib/models';

export interface LoginRequest {
  email: string;
  password: string;
}

export interface RegisterRequest {
  email: string;
  password: string;
  name: string;
  phone?: string;
  location?: string;
  linkedin?: string;
  github?: string;
}

export interface AuthResponse {
  success: boolean;
  message?: string;
  user: IUserSanitized;
  tokens: {
    accessToken: string;
    refreshToken: string;
    expiresIn: number;
  };
}

export const authApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    login: builder.mutation<AuthResponse, LoginRequest>({
      query: (credentials) => ({
        url: '/auth/login',
        method: 'POST',
        body: credentials,
      }),
      async onQueryStarted(_arg, { dispatch, queryFulfilled }) {
        try {
          const { data } = await queryFulfilled;
          dispatch(
            setCredentials({
              user: data.user,
              tokens: data.tokens,
            })
          );
        } catch (err) {}
      },
      invalidatesTags: ['User'],
    }),

    register: builder.mutation<AuthResponse, RegisterRequest>({
      query: (userData) => ({
        url: '/auth/register',
        method: 'POST',
        body: userData,
      }),
      async onQueryStarted(_arg, { dispatch, queryFulfilled }) {
        try {
          const { data } = await queryFulfilled;
          dispatch(
            setCredentials({
              user: data.user,
              tokens: data.tokens,
            })
          );
        } catch (err) {}
      },
      invalidatesTags: ['User'],
    }),

    logout: builder.mutation<{ success: boolean; message: string }, void>({
      query: () => ({
        url: '/auth/logout',
        method: 'POST',
      }),
      async onQueryStarted(_arg, { dispatch, queryFulfilled }) {
        // Clear client auth state optimistically instead of waiting on the
        // server round trip - the redirect to /login shouldn't be gated on
        // the (session-revocation) DB writes the logout route performs.
        dispatch(logout());
        // Wipe the entire RTK Query cache so the next user never sees
        // stale data from the previous session.
        dispatch(baseApi.util.resetApiState());
        try {
          await queryFulfilled;
        } catch {
          // Best-effort: cookies/session are still cleared server-side even
          // if this response is slow or fails; client state is already reset.
        }
      },
    }),

    getMe: builder.query<{ success: boolean; user: IUserSanitized }, void>({
      query: () => '/auth/me',
      providesTags: ['User'],
      async onQueryStarted(_arg, { dispatch, queryFulfilled }) {
        try {
          const { data } = await queryFulfilled;
          if (data.user) {
            dispatch(setCredentials({ user: data.user }));
          }
        } catch (err) {}
      },
    }),
  }),
});

export const {
  useLoginMutation,
  useRegisterMutation,
  useLogoutMutation,
  useGetMeQuery,
  useLazyGetMeQuery,
} = authApi;
