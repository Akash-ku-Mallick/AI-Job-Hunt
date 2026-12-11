import { createApi, fetchBaseQuery } from '@reduxjs/toolkit/query/react';

const resolveBaseUrl = (): string => {
  const envBaseUrl = import.meta.env.VITE_API_BASE_URL?.trim();
  if (envBaseUrl) {
    return envBaseUrl.replace(/\/+$/, '');
  }
  if (typeof window !== 'undefined' && window.location.origin.includes('localhost')) {
    return 'http://localhost:5001';
  }
  return '';
};

export const emptySplitApi = createApi({
  reducerPath: 'landingApi',
  baseQuery: fetchBaseQuery({
    baseUrl: resolveBaseUrl(),
  }),
  tagTypes: ['Contributors', 'Stats', 'Feedback'],
  endpoints: () => ({}),
});
