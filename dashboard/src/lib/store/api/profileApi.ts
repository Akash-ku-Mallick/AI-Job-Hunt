import { baseApi } from './baseApi';

export interface IUserResume {
  url: string;
  publicId: string;
  format?: string;
  bytes?: number;
  originalFilename?: string;
  previewUrl?: string;
  uploadedAt: string;
}

export interface ProfileData {
  name: string;
  email: string;
  phone: string;
  location: string;
  linkedin: string;
  github: string;
  userType?: string;
  resume?: IUserResume | null;
}

export const profileApi = baseApi.injectEndpoints({
  overrideExisting: true,
  endpoints: (builder) => ({
    getProfile: builder.query<ProfileData, void>({
      query: () => '/profile',
      providesTags: ['User'],
    }),

    updateProfile: builder.mutation<{ success: boolean; message?: string }, Partial<ProfileData>>({
      query: (data) => ({
        url: '/profile',
        method: 'POST',
        body: data,
      }),
      invalidatesTags: ['User'],
    }),

    getWritingSamples: builder.query<{ samples: string[] }, void>({
      query: () => '/profile/writing-samples',
      providesTags: ['User'],
    }),

    saveWritingSamples: builder.mutation<{ success: boolean; samples: string[] }, { samples: string[] }>({
      query: (body) => ({
        url: '/profile/writing-samples',
        method: 'POST',
        body,
      }),
      invalidatesTags: ['User'],
    }),

    uploadResume: builder.mutation<
      { success: boolean; message: string; resume: IUserResume; resumeContext?: string; resumeContextUpdatedAt?: string },
      FormData
    >({
      query: (formData) => ({
        url: '/profile/resume',
        method: 'POST',
        body: formData,
      }),
      invalidatesTags: ['User', 'Activities'],
    }),

    deleteResume: builder.mutation<{ success: boolean; message: string }, void>({
      query: () => ({
        url: '/profile/resume',
        method: 'DELETE',
      }),
      invalidatesTags: ['User', 'Activities'],
    }),

    extractProfileFromPdf: builder.mutation<ProfileData, void>({
      query: () => ({
        url: '/profile/extract',
        method: 'POST',
      }),
      invalidatesTags: ['User'],
    }),

    deleteAccount: builder.mutation<
      { success: boolean; mode: 'revoke_access' | 'delete_completely'; message: string },
      { mode: 'revoke_access' | 'delete_completely'; password: string; confirmationText?: string }
    >({
      query: (body) => ({
        url: '/profile/account',
        method: 'DELETE',
        body,
      }),
    }),
  }),
});

export const {
  useGetProfileQuery,
  useUpdateProfileMutation,
  useGetWritingSamplesQuery,
  useSaveWritingSamplesMutation,
  useUploadResumeMutation,
  useDeleteResumeMutation,
  useExtractProfileFromPdfMutation,
  useDeleteAccountMutation,
} = profileApi;
