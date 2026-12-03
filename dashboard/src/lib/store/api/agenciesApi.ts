import { baseApi } from './baseApi';
import type {
  AgencyEmailThread,
  AgencyNote,
  AgencyRecord,
  AgencyStaffContact,
} from '@/lib/agencies/constants';
import type { AgencyAnalyticsData } from '@/components/agencies/AgencyAnalyticsView';

export interface AgencyUserContext {
  name: string;
  linkedin: string;
  phone: string;
  hasResume: boolean;
  resumeName: string;
  hasResumeKnowledgeBase: boolean;
  senderEmail: string;
  smtpConfigured: boolean;
  defaultFooter: string;
}

export interface AgencyWorkspacePayload {
  agency: AgencyRecord;
  staff: AgencyStaffContact[];
  threads: AgencyEmailThread[];
  notes: AgencyNote[];
  userContext: AgencyUserContext;
}

export interface CreateAgencyRequest {
  name: string;
  priority?: number;
  website?: string;
  domains?: string;
  registerUrl?: string;
  jobsUrl?: string;
  generalEmails?: string;
  whatsapp?: string;
  locations?: string;
  targetRoles?: string;
  expectedCtc?: string;
  strategyNote?: string;
}

export interface UpdateAgencyRequest {
  id: string;
  patch: Partial<AgencyRecord> & Record<string, unknown>;
}

export interface DiscoverAgencyStaffRequest {
  agencyId: string;
  mode: 'discover';
  allowPaid: boolean;
  maxReveals?: number;
}

export interface ManualAgencyStaffRequest {
  agencyId: string;
  mode: 'manual';
  name: string;
  title: string;
  email: string;
  linkedinUrl: string;
  location: string;
  phone: string;
  isGenericMailbox: boolean;
}

export const agenciesApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    getAgencies: builder.query<{ agencies: AgencyRecord[] }, void>({
      query: () => '/agencies',
      providesTags: ['Agencies'],
    }),

    createAgency: builder.mutation<{ agency: AgencyRecord; error?: string }, CreateAgencyRequest>({
      query: (body) => ({
        url: '/agencies',
        method: 'POST',
        body,
      }),
      invalidatesTags: ['Agencies'],
    }),

    getAgencyWorkspace: builder.query<AgencyWorkspacePayload, string>({
      query: (agencyId) => `/agencies/${encodeURIComponent(agencyId)}`,
      providesTags: (_res, _err, id) => ['Agencies', { type: 'Agencies', id }],
    }),

    updateAgency: builder.mutation<{ agency: AgencyRecord; error?: string }, UpdateAgencyRequest>({
      query: ({ id, patch }) => ({
        url: `/agencies/${encodeURIComponent(id)}`,
        method: 'PATCH',
        body: patch,
      }),
      invalidatesTags: (_res, _err, { id }) => ['Agencies', { type: 'Agencies', id }],
    }),

    deleteAgency: builder.mutation<{ success: boolean; error?: string }, string>({
      query: (id) => ({
        url: `/agencies/${encodeURIComponent(id)}`,
        method: 'DELETE',
      }),
      invalidatesTags: ['Agencies'],
    }),

    getAgencyAnalytics: builder.query<AgencyAnalyticsData, void>({
      query: () => '/agencies/analytics',
      providesTags: ['Agencies'],
    }),

    addOrDiscoverAgencyStaff: builder.mutation<
      {
        discovered?: number;
        inserted?: number;
        updated?: number;
        mode?: string;
        contact?: AgencyStaffContact;
        error?: string;
      },
      DiscoverAgencyStaffRequest | ManualAgencyStaffRequest
    >({
      query: ({ agencyId, ...body }) => ({
        url: `/agencies/${encodeURIComponent(agencyId)}/contacts`,
        method: 'POST',
        body,
      }),
      invalidatesTags: (_res, _err, { agencyId }) => [
        'Agencies',
        'HRContacts',
        { type: 'Agencies', id: agencyId },
      ],
    }),

    unlinkAgencyStaff: builder.mutation<
      { success: boolean; error?: string },
      { agencyId: string; contactId: string }
    >({
      query: ({ agencyId, contactId }) => ({
        url: `/agencies/${encodeURIComponent(agencyId)}/contacts?contactId=${encodeURIComponent(contactId)}`,
        method: 'DELETE',
      }),
      invalidatesTags: (_res, _err, { agencyId }) => ['Agencies', { type: 'Agencies', id: agencyId }],
    }),

    addAgencyNote: builder.mutation<
      { note: AgencyNote; error?: string },
      {
        agencyId: string;
        kind: AgencyNote['kind'];
        title: string;
        content: string;
        pinned?: boolean;
      }
    >({
      query: ({ agencyId, ...body }) => ({
        url: `/agencies/${encodeURIComponent(agencyId)}/notes`,
        method: 'POST',
        body,
      }),
      invalidatesTags: (_res, _err, { agencyId }) => ['Agencies', { type: 'Agencies', id: agencyId }],
    }),

    updateAgencyNote: builder.mutation<
      { note: AgencyNote; error?: string },
      { agencyId: string; noteId: string; pinned?: boolean; title?: string; content?: string }
    >({
      query: ({ agencyId, ...body }) => ({
        url: `/agencies/${encodeURIComponent(agencyId)}/notes`,
        method: 'PATCH',
        body,
      }),
      invalidatesTags: (_res, _err, { agencyId }) => ['Agencies', { type: 'Agencies', id: agencyId }],
    }),

    deleteAgencyNote: builder.mutation<
      { success: boolean; error?: string },
      { agencyId: string; noteId: string }
    >({
      query: ({ agencyId, noteId }) => ({
        url: `/agencies/${encodeURIComponent(agencyId)}/notes?noteId=${encodeURIComponent(noteId)}`,
        method: 'DELETE',
      }),
      invalidatesTags: (_res, _err, { agencyId }) => ['Agencies', { type: 'Agencies', id: agencyId }],
    }),
  }),
});

export const {
  useGetAgenciesQuery,
  useCreateAgencyMutation,
  useGetAgencyWorkspaceQuery,
  useUpdateAgencyMutation,
  useDeleteAgencyMutation,
  useGetAgencyAnalyticsQuery,
  useAddOrDiscoverAgencyStaffMutation,
  useUnlinkAgencyStaffMutation,
  useAddAgencyNoteMutation,
  useUpdateAgencyNoteMutation,
  useDeleteAgencyNoteMutation,
} = agenciesApi;
