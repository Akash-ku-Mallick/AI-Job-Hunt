import { baseApi } from './baseApi';

export interface CustomSearchResult {
  title: string;
  link: string;
  snippet: string;
}

export interface CustomSearchResponse {
  results: CustomSearchResult[];
  query: string;
}

export const customSearchApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    executeCustomSearch: builder.query<CustomSearchResponse, string>({
      query: (query) => `/custom-search?q=${encodeURIComponent(query)}`,
    }),

    setCustomUrl: builder.mutation<{ success: boolean; message?: string }, { customUrl: string }>({
      query: (body) => ({
        url: '/custom-search',
        method: 'POST',
        body,
      }),
      invalidatesTags: ['Jobs', 'Activities'],
    }),
  }),
});

export const {
  useExecuteCustomSearchQuery,
  useLazyExecuteCustomSearchQuery,
  useSetCustomUrlMutation,
} = customSearchApi;
