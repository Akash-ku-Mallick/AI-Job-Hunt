import { createApi, fetchBaseQuery } from '@reduxjs/toolkit/query/react';

export const emptySplitApi = createApi({
  reducerPath: 'landingApi',
  baseQuery: fetchBaseQuery({
    baseUrl: typeof window !== 'undefined' && window.location.origin.includes('localhost') 
      ? 'http://localhost:5001' 
      : '',
  }),
  tagTypes: ['Contributors', 'Stats', 'Feedback'],
  endpoints: () => ({}),
});
