import { baseApi } from './baseApi';

export interface ProfileData {
  name: string;
  email: string;
  phone: string;
  location: string;
  linkedin: string;
  github: string;
  userType?: string;
}

export const profileApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    getProfile: builder.query<ProfileData, void>({
      query: () => '/profile',
      providesTags: ['User'],
    }),

    updateProfile: builder.mutation<{ success: boolean; message?: string }, ProfileData>({
      query: (data) => ({
        url: '/profile',
        method: 'POST',
        body: data,
      }),
      invalidatesTags: ['User'],
    }),

    extractProfileFromPdf: builder.mutation<ProfileData, void>({
      query: () => ({
        url: '/profile/extract',
        method: 'POST',
      }),
      invalidatesTags: ['User'],
    }),
  }),
});

export const {
  useGetProfileQuery,
  useUpdateProfileMutation,
  useExtractProfileFromPdfMutation,
} = profileApi;
