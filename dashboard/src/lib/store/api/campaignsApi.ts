import { baseApi } from './baseApi';

// Cold-outreach campaigns (/api/outreach/*). Documents mirror campaigns/store.py.

export type CampaignStatus = 'draft' | 'active' | 'paused' | 'completed' | 'archived';
export type EnrollmentState =
  | 'scheduled' | 'awaiting_approval' | 'sending' | 'paused_ooo'
  | 'replied' | 'completed' | 'bounced' | 'unsubscribed' | 'stopped' | 'failed';
export type ReplyLabel =
  | 'interested' | 'referral' | 'question' | 'not_now' | 'not_interested' | 'unsubscribe' | 'ooo' | 'bounce' | 'other';

export interface ProspectFilters {
  search?: string;
  company?: string;
  location?: string;
  title?: string;
  list?: string;
  seniority?: '' | 'leadership' | 'manager' | 'recruiter';
  companySize?: string;
  industry?: string;
  email?: '' | 'verified' | 'any' | 'none';
  hideContacted?: boolean;
  hideInCampaign?: boolean;
}

export interface Prospect {
  id: string;
  name: string;
  title: string;
  company: string;
  location: string;
  linkedinUrl: string;
  list: string;
  companySize: string | null;
  industry: string | null;
  email: string | null;
  emailLabel: string | null;
  contacted: boolean;
  lastContactedAt: string | null;
  replied: boolean;
  enrollment: { campaignId: string; campaignName: string; state: EnrollmentState; active: boolean } | null;
}

export interface ProspectsResponse {
  prospects: Prospect[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  facets?: { lists: string[]; companySizes: string[]; industries: string[] };
  dbConnected: boolean;
}

export interface CampaignStep {
  stepId: string;
  type: 'email' | 'linkedin_task';
  delay: { days: number; hours: number; minutes: number; businessDaysOnly: boolean };
  ai: { mode: 'ai' | 'template' };
  template: { subject: string; body: string };
}

export interface CampaignSettings {
  dailyCap: number;
  timezone: string;
  window: { days: number[]; start: string; end: string };
  approval: 'auto' | 'review_first_n' | 'review_all';
  reviewFirstN: number;
  stopOnCompanyReply: boolean;
  requireVerified: boolean;
  attachResume: boolean;
  draftLeadMinutes: number;
}

export interface CampaignStats {
  enrolled?: number; sent?: number; bounced?: number; replied?: number; positive?: number;
  unsubscribed?: number; ooo?: number; completed?: number;
}

export interface Campaign {
  _id: string;
  name: string;
  status: CampaignStatus;
  mailboxId: string | null;
  goal: { role: string; pitch: string };
  steps: CampaignStep[];
  settings: CampaignSettings;
  stats: CampaignStats;
  states?: Partial<Record<EnrollmentState, number>>;
  createdAt: string;
  updatedAt: string;
  startedAt?: string;
}

export interface CampaignDetail {
  campaign: Campaign;
  states: Partial<Record<EnrollmentState, number>>;
  sentPerStep: Record<string, number>;
  mailbox: { _id: string; email: string; limits: { dailyCap: number; minGapSec: number; maxGapSec: number }; timezone: string } | null;
}

export interface Enrollment {
  _id: string;
  campaignId: string;
  contactId: string;
  toEmail: string;
  emailLabel: string;
  contact: { firstName: string; lastName: string; title: string; company: string; location: string; linkedinUrl: string };
  state: EnrollmentState;
  active: boolean;
  stepIndex: number;
  nextRunAt: string | null;
  resumeAt?: string;
  attempts: number;
  lastError?: string | null;
  stoppedReason?: string | null;
  lastSentAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface Draft {
  _id: string;
  enrollmentId: string;
  campaignId: string;
  threadId: string | null;
  kind: 'email' | 'followup' | 'linkedin_note' | 'reply';
  stepIndex: number | null;
  subject: string;
  body: string;
  source: string;
  status: 'pending' | 'approved' | 'sent' | 'rejected' | 'stale';
  editedByUser: boolean;
  createdAt: string;
  campaignName?: string;
  enrollment?: { _id: string; contact: Enrollment['contact']; toEmail: string; state: EnrollmentState; nextRunAt: string | null } | null;
}

export interface Thread {
  _id: string;
  campaignId: string;
  enrollmentId: string;
  toEmail: string;
  contact: Enrollment['contact'];
  subject: string;
  unread: number;
  status: 'open' | 'needs_reply' | 'closed';
  lastLabel?: ReplyLabel;
  lastMessageAt: string;
  lastInboundAt?: string;
  campaignName?: string;
  preview?: string;
  lastDirection?: 'in' | 'out';
  messageCount?: number;
}

export interface Message {
  _id: string;
  direction: 'in' | 'out';
  kind: string;
  from: string;
  fromName?: string;
  to: string[];
  subject: string;
  bodyText: string;
  newText?: string;
  status: string;
  classification?: { label: ReplyLabel; summary?: string };
  rfcMessageId: string;
  inReplyTo?: string;
  at: string;
}

export interface OutreachTask {
  _id: string;
  campaignId: string;
  enrollmentId: string;
  type: 'linkedin_note';
  linkedinUrl?: string;
  contact: Enrollment['contact'];
  body: string;
  status: 'open' | 'done' | 'skipped';
  dueAt: string;
  campaignName?: string;
}

export type InboxView = 'replies' | 'all' | 'approvals' | 'tasks';

export interface InboxResponse<T> {
  items: T[];
  total: number;
  page: number;
  totalPages: number;
  counts: { approvals: number; unread: number; tasks: number };
}

export interface Analytics {
  days: number;
  totals: Record<'enrolled' | 'sent' | 'bounced' | 'replied' | 'positive' | 'unsubscribed' | 'ooo' | 'reply_sent' | 'delivered' | 'activeNow', number>;
  rates: { reply: number; positive: number; bounce: number };
  daily: { date: string; sent: number; replied: number; bounced: number }[];
  steps: { step: number; sent: number; replied: number; positive: number }[];
  labels: Record<string, number>;
  campaigns: Pick<Campaign, '_id' | 'name' | 'status' | 'stats' | 'settings' | 'createdAt'>[];
  mailbox: { email: string; dailyCap: number; sentToday: number; lastSyncAt: string | null; syncError: string | null } | null;
}

export interface Mailbox {
  _id: string;
  email: string;
  provider: string;
  limits: { dailyCap: number; minGapSec: number; maxGapSec: number };
  timezone: string;
  status: 'active' | 'paused';
  sentToday: number;
  sync: { lastSyncAt?: string; lastError?: string | null } | null;
}

export interface OutreachWorkerStatus {
  campaignWorkerOnline: boolean;
  automationWorkerOnline: boolean;
  schedulerOnline: boolean;
  pid: number | null;
  heartbeatAt: string | null;
  dbConnected: boolean;
}

export interface EnrollResult {
  enrolled: number;
  skipped: number;
  skippedReasons: Record<string, number>;
  requested: number;
  capped: boolean;
}

const toParams = (f: ProspectFilters & { page?: number; limit?: number; facets?: boolean }) => {
  const p: Record<string, string> = {};
  for (const [k, v] of Object.entries(f)) {
    if (v === undefined || v === '' || v === false) continue;
    p[k] = v === true ? '1' : String(v);
  }
  return p;
};

export const campaignsApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    getProspects: builder.query<ProspectsResponse, ProspectFilters & { page?: number; limit?: number; facets?: boolean }>({
      query: (args) => ({ url: '/outreach/prospects', params: toParams(args) }),
      providesTags: ['OutreachProspects'],
    }),
    enrichCompanies: builder.mutation<{ asked: number; enriched: number; cached: number; remaining?: number; message?: string }, { filter: ProspectFilters }>({
      query: (body) => ({ url: '/outreach/enrich', method: 'POST', body }),
      invalidatesTags: ['OutreachProspects'],
    }),
    getCampaigns: builder.query<{ campaigns: Campaign[] }, { archived?: boolean } | void>({
      query: (args) => ({ url: '/outreach/campaigns', params: args && args.archived ? { archived: '1' } : {} }),
      providesTags: ['OutreachCampaigns'],
    }),
    getCampaign: builder.query<CampaignDetail, string>({
      query: (id) => `/outreach/campaigns/${id}`,
      providesTags: (_r, _e, id) => [{ type: 'OutreachCampaigns', id }],
    }),
    createCampaign: builder.mutation<{ campaign: Campaign }, Partial<Pick<Campaign, 'name' | 'goal' | 'steps' | 'settings'>>>({
      query: (body) => ({ url: '/outreach/campaigns', method: 'POST', body }),
      invalidatesTags: ['OutreachCampaigns'],
    }),
    updateCampaign: builder.mutation<{ campaign: Campaign }, { id: string } & Partial<Pick<Campaign, 'name' | 'goal' | 'steps' | 'settings' | 'status'>>>({
      query: ({ id, ...body }) => ({ url: `/outreach/campaigns/${id}`, method: 'PATCH', body }),
      invalidatesTags: (_r, _e, { id }) => ['OutreachCampaigns', { type: 'OutreachCampaigns', id }, 'OutreachAnalytics', 'OutreachInbox'],
    }),
    enrollProspects: builder.mutation<EnrollResult, { id: string; contactIds?: string[]; filter?: ProspectFilters; excludeIds?: string[] }>({
      query: ({ id, ...body }) => ({ url: `/outreach/campaigns/${id}/enroll`, method: 'POST', body }),
      invalidatesTags: (_r, _e, { id }) => ['OutreachProspects', 'OutreachCampaigns', { type: 'OutreachCampaigns', id }, 'OutreachAnalytics'],
    }),
    getEnrollments: builder.query<{ enrollments: Enrollment[]; total: number; totalPages: number }, { id: string; state?: string; page?: number }>({
      query: ({ id, ...params }) => ({ url: `/outreach/campaigns/${id}/enrollments`, params: toParams(params as any) }),
      providesTags: (_r, _e, { id }) => [{ type: 'OutreachCampaigns', id }],
    }),
    updateEnrollment: builder.mutation<{ enrollment: Enrollment }, { campaignId: string; enrollmentId: string; action: 'stop' | 'send_now' }>({
      query: ({ campaignId, ...body }) => ({ url: `/outreach/campaigns/${campaignId}/enrollments`, method: 'PATCH', body }),
      invalidatesTags: (_r, _e, { campaignId }) => [{ type: 'OutreachCampaigns', id: campaignId }, 'OutreachProspects', 'OutreachInbox'],
    }),
    getInbox: builder.query<InboxResponse<any>, { view: InboxView; campaignId?: string; page?: number }>({
      query: (params) => ({ url: '/outreach/inbox', params: toParams(params as any) }),
      providesTags: ['OutreachInbox'],
    }),
    getThread: builder.query<{ thread: Thread; messages: Message[]; drafts: Draft[]; enrollment: Enrollment | null; campaign: Pick<Campaign, '_id' | 'name' | 'steps' | 'status'> | null }, string>({
      query: (id) => `/outreach/threads/${id}`,
      providesTags: (_r, _e, id) => [{ type: 'OutreachInbox', id }],
    }),
    updateThread: builder.mutation<{ ok: boolean }, { id: string; read?: boolean; status?: Thread['status'] }>({
      query: ({ id, ...body }) => ({ url: `/outreach/threads/${id}`, method: 'PATCH', body }),
      invalidatesTags: ['OutreachInbox'],
    }),
    updateDraft: builder.mutation<{ draft: Draft }, { id: string; action: 'save' | 'approve'; subject?: string; body?: string }>({
      query: ({ id, ...body }) => ({ url: `/outreach/drafts/${id}`, method: 'PATCH', body }),
      invalidatesTags: ['OutreachInbox', 'OutreachCampaigns'],
    }),
    sendReply: builder.mutation<{ ok: boolean; messageId?: string }, { id: string; body?: string }>({
      query: ({ id, ...body }) => ({ url: `/outreach/drafts/${id}`, method: 'POST', body }),
      invalidatesTags: ['OutreachInbox', 'OutreachAnalytics'],
    }),
    regenerateDraft: builder.mutation<{ success: boolean; draftId: string; subject: string; body: string; source: string }, { enrollmentId?: string; threadId?: string }>({
      query: (body) => ({ url: '/outreach/drafts/regenerate', method: 'POST', body }),
      invalidatesTags: ['OutreachInbox'],
    }),
    updateTask: builder.mutation<{ ok: boolean }, { id: string; status: 'done' | 'skipped' }>({
      query: ({ id, ...body }) => ({ url: `/outreach/tasks/${id}`, method: 'PATCH', body }),
      invalidatesTags: ['OutreachInbox'],
    }),
    getOutreachAnalytics: builder.query<Analytics, { days?: number; campaignId?: string }>({
      query: (params) => ({ url: '/outreach/analytics', params: toParams(params as any) }),
      providesTags: ['OutreachAnalytics'],
    }),
    runOutreachNow: builder.mutation<{ success: boolean; outcomes?: Record<string, number>; sync?: any; error?: string }, void>({
      query: () => ({ url: '/outreach/run', method: 'POST' }),
      invalidatesTags: ['OutreachInbox', 'OutreachCampaigns', 'OutreachAnalytics', 'OutreachProspects', 'OutreachMailbox'],
    }),
    getMailbox: builder.query<{ mailbox: Mailbox | null; error?: string }, void>({
      query: () => '/outreach/mailbox',
      providesTags: ['OutreachMailbox'],
    }),
    updateMailbox: builder.mutation<{ mailbox: Mailbox }, Partial<{ dailyCap: number; minGapSec: number; maxGapSec: number; timezone: string; status: 'active' | 'paused' }>>({
      query: (body) => ({ url: '/outreach/mailbox', method: 'PATCH', body }),
      invalidatesTags: ['OutreachMailbox', 'OutreachAnalytics'],
    }),
    getSuppressions: builder.query<{ items: { _id: string; email?: string; domain?: string; reason: string; at: string }[] }, void>({
      query: () => '/outreach/suppressions',
      providesTags: ['OutreachMailbox'],
    }),
    addSuppression: builder.mutation<{ ok: boolean }, { value: string }>({
      query: (body) => ({ url: '/outreach/suppressions', method: 'POST', body }),
      invalidatesTags: ['OutreachMailbox', 'OutreachProspects'],
    }),
    removeSuppression: builder.mutation<{ ok: boolean }, string>({
      query: (id) => ({ url: '/outreach/suppressions', method: 'DELETE', params: { id } }),
      invalidatesTags: ['OutreachMailbox'],
    }),
    getOutreachWorkerStatus: builder.query<OutreachWorkerStatus, void>({
      query: () => '/outreach/worker',
      providesTags: ['OutreachWorker'],
    }),
    startOutreachWorker: builder.mutation<{ success: boolean; pid?: number; alreadyRunning?: boolean; message: string }, void>({
      query: () => ({ url: '/outreach/worker', method: 'POST' }),
      invalidatesTags: ['OutreachWorker', 'OutreachCampaigns', 'OutreachMailbox'],
    }),
    stopOutreachWorker: builder.mutation<{ success: boolean; stopped: boolean; message: string }, void>({
      query: () => ({ url: '/outreach/worker', method: 'DELETE' }),
      invalidatesTags: ['OutreachWorker'],
    }),
  }),
});

export const {
  useGetProspectsQuery,
  useEnrichCompaniesMutation,
  useGetCampaignsQuery,
  useGetCampaignQuery,
  useCreateCampaignMutation,
  useUpdateCampaignMutation,
  useEnrollProspectsMutation,
  useGetEnrollmentsQuery,
  useUpdateEnrollmentMutation,
  useGetInboxQuery,
  useGetThreadQuery,
  useUpdateThreadMutation,
  useUpdateDraftMutation,
  useSendReplyMutation,
  useRegenerateDraftMutation,
  useUpdateTaskMutation,
  useGetOutreachAnalyticsQuery,
  useRunOutreachNowMutation,
  useGetMailboxQuery,
  useUpdateMailboxMutation,
  useGetSuppressionsQuery,
  useAddSuppressionMutation,
  useRemoveSuppressionMutation,
  useGetOutreachWorkerStatusQuery,
  useStartOutreachWorkerMutation,
  useStopOutreachWorkerMutation,
} = campaignsApi;
