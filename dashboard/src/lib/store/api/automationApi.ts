import { baseApi } from './baseApi';

export type AutomationSource = 'linkedin' | 'indeed' | 'hirist' | 'naukri';
export type AutomationQueueStatus =
  | 'pending_email'
  | 'pending_approval'
  | 'approved'
  | 'sending'
  | 'sent'
  | 'skipped'
  | 'failed';
export type AutomationCommand = 'run' | 'pause' | 'resume';

export interface AutomationRunSummary {
  scraped?: number;
  qualified?: number;
  autoSent?: number;
  queued?: number;
  errors?: string[];
}

export interface AutomationSettings {
  enabled: boolean;
  intervalMinutes: number;
  sources: AutomationSource[];
  activeHours: { start: string; end: string };
  maxJobsPerRun: number;
  dailyEmailCap: number;
  autoSend: { enabled: boolean; minScore: number; requireVerified: boolean };
  paused: boolean;
  lastRunAt: string | null;
  nextRunAt: string | null;
  lastRunStatus: 'ok' | 'error' | 'auth_required' | 'skipped' | null;
  lastRunSummary: AutomationRunSummary | null;
  updatedAt: string | null;
}

export type AutomationSettingsInput = Partial<
  Pick<
    AutomationSettings,
    'enabled' | 'intervalMinutes' | 'sources' | 'activeHours' | 'maxJobsPerRun' | 'dailyEmailCap' | 'autoSend' | 'paused'
  >
>;

export interface AutomationRun {
  _id: string;
  startedAt: string | null;
  finishedAt: string | null;
  trigger: 'schedule' | 'manual' | null;
  status: string | null;
  summary: AutomationRunSummary | null;
  log: string[];
}

export interface AutomationStatusResponse {
  settings: AutomationSettings;
  workerOnline: boolean;
  heartbeatAt: string | null;
  workerVersion?: string | null;
  lastRun: AutomationRun | null;
  todaySent: number;
  todaySentBreakdown: { queue: number; auto: number };
  queueCounts: Partial<Record<AutomationQueueStatus, number>>;
  authRequired: string[];
  authMessage: string | null;
  dbConnected: boolean;
}

export interface AutomationQueueItem {
  _id: string;
  jobRef: string;
  title: string;
  company: string;
  location: string;
  score: number | null;
  status: AutomationQueueStatus;
  contactEmail: string | null;
  contactName: string | null;
  emailVerified: boolean;
  draft: { subject: string; body: string } | null;
  resumeUrl: string | null;
  reason: string;
  createdAt: string | null;
  updatedAt: string | null;
  sentAt: string | null;
  error: string | null;
}

export interface AutomationQueueResponse {
  items: AutomationQueueItem[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export type AutomationQueueAction =
  | { action: 'send'; email?: string }
  | { action: 'skip' }
  | { action: 'set_email'; email: string }
  | { action: 'edit_draft'; subject: string; body: string };

/** Poll intervals (ms) used by the automation page. */
export const AUTOMATION_STATUS_POLL_MS = 15_000;
export const AUTOMATION_QUEUE_POLL_MS = 30_000;

export const automationApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    getAutomationStatus: builder.query<AutomationStatusResponse, void>({
      query: () => '/automation/status',
      providesTags: ['AutomationStatus'],
    }),

    getAutomationSettings: builder.query<{ settings: AutomationSettings }, void>({
      query: () => '/automation/settings',
      providesTags: ['AutomationSettings'],
    }),

    updateAutomationSettings: builder.mutation<
      { success: boolean; settings: AutomationSettings },
      AutomationSettingsInput
    >({
      query: (body) => ({ url: '/automation/settings', method: 'PUT', body }),
      invalidatesTags: ['AutomationSettings', 'AutomationStatus'],
    }),

    sendAutomationCommand: builder.mutation<
      { success: boolean; queued: boolean; message: string },
      AutomationCommand | void
    >({
      query: (command) => ({ url: '/automation/run', method: 'POST', body: { command: command || 'run' } }),
      invalidatesTags: ['AutomationStatus', 'AutomationSettings'],
    }),

    getAutomationQueue: builder.query<
      AutomationQueueResponse,
      { status?: AutomationQueueStatus; page?: number; limit?: number } | void
    >({
      query: (args) => {
        const params = new URLSearchParams();
        if (args?.status) params.set('status', args.status);
        if (args?.page) params.set('page', String(args.page));
        if (args?.limit) params.set('limit', String(args.limit));
        const qs = params.toString();
        return `/automation/queue${qs ? `?${qs}` : ''}`;
      },
      providesTags: ['AutomationQueue'],
    }),

    updateAutomationQueueItem: builder.mutation<
      { success: boolean; item: AutomationQueueItem },
      { id: string } & AutomationQueueAction
    >({
      query: ({ id, ...body }) => ({ url: `/automation/queue/${id}`, method: 'PATCH', body }),
      invalidatesTags: ['AutomationQueue', 'AutomationStatus'],
    }),
  }),
});

export const {
  useGetAutomationStatusQuery,
  useGetAutomationSettingsQuery,
  useUpdateAutomationSettingsMutation,
  useSendAutomationCommandMutation,
  useGetAutomationQueueQuery,
  useUpdateAutomationQueueItemMutation,
} = automationApi;
