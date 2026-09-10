import { createSlice, PayloadAction } from '@reduxjs/toolkit';
import { IUserSanitized } from '@/app/lib/models';

export interface AuthState {
  user: IUserSanitized | null;
  accessToken: string | null;
  refreshToken: string | null;
  isAuthenticated: boolean;
  isInitialized: boolean;
}

const initialState: AuthState = {
  user: null,
  accessToken: null,
  refreshToken: null,
  isAuthenticated: false,
  isInitialized: false,
};

export const authSlice = createSlice({
  name: 'auth',
  initialState,
  reducers: {
    setCredentials: (
      state,
      action: PayloadAction<{
        user?: IUserSanitized;
        tokens?: {
          accessToken: string;
          refreshToken: string;
          expiresIn?: number;
        };
      }>
    ) => {
      const { user, tokens } = action.payload;
      if (user) {
        state.user = user;
      }
      if (tokens) {
        state.accessToken = tokens.accessToken;
        state.refreshToken = tokens.refreshToken;
      }
      state.isAuthenticated = Boolean(state.user || state.accessToken);
      state.isInitialized = true;

      if (typeof window !== 'undefined') {
        if (state.user) {
          localStorage.setItem('auth_user', JSON.stringify(state.user));
        }
        if (tokens?.accessToken) {
          localStorage.setItem('access_token', tokens.accessToken);
        }
        if (tokens?.refreshToken) {
          localStorage.setItem('refresh_token', tokens.refreshToken);
        }
      }
    },
    updateUser: (state, action: PayloadAction<Partial<IUserSanitized>>) => {
      if (state.user) {
        state.user = { ...state.user, ...action.payload };
        if (typeof window !== 'undefined') {
          localStorage.setItem('auth_user', JSON.stringify(state.user));
        }
      }
    },
    logout: (state) => {
      state.user = null;
      state.accessToken = null;
      state.refreshToken = null;
      state.isAuthenticated = false;
      state.isInitialized = true;

      if (typeof window !== 'undefined') {
        localStorage.removeItem('auth_user');
        localStorage.removeItem('access_token');
        localStorage.removeItem('refresh_token');
      }
    },
    initializeAuth: (state) => {
      if (typeof window !== 'undefined') {
        try {
          const storedUser = localStorage.getItem('auth_user');
          const storedAccessToken = localStorage.getItem('access_token');
          const storedRefreshToken = localStorage.getItem('refresh_token');

          if (storedUser) {
            state.user = JSON.parse(storedUser);
          }
          if (storedAccessToken) {
            state.accessToken = storedAccessToken;
          }
          if (storedRefreshToken) {
            state.refreshToken = storedRefreshToken;
          }
          state.isAuthenticated = Boolean(state.user || state.accessToken);
        } catch (e) {
          console.error('Failed to parse local auth state:', e);
        }
      }
      state.isInitialized = true;
    },
  },
});

export const { setCredentials, updateUser, logout, initializeAuth } = authSlice.actions;
export default authSlice.reducer;
