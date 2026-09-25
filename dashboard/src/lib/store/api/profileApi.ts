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
  }),
});

export const {
  useGetProfileQuery,
  useUpdateProfileMutation,
  useUploadResumeMutation,
  useDeleteResumeMutation,
  useExtractProfileFromPdfMutation,
} = profileApi;
