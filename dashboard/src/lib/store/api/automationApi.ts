import { baseApi } from './baseApi';

export type AutomationSource = 'linkedin' | 'indeed' | 'hirist' | 'naukri' | 'greenhouse';
export type AutomationQueueStatus =
  | 'pending_email'
  | 'pending_approval'
  | 'approved'
  | 'sending'
  | 'sent'
  | 'skipped'
  | 'failed';
export type AutomationCommand = 'run' | 'pause' | 'resume' | 'stop';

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
  emailWriting: 'ai' | 'template';
  lastRunAt: string | null;
  nextRunAt: string | null;
  lastRunStatus: 'ok' | 'error' | 'auth_required' | 'skipped' | 'cancelled' | 'abandoned' | 'failed' | null;
  lastRunSummary: AutomationRunSummary | null;
  updatedAt: string | null;
}

export type AutomationSettingsInput = Partial<
  Pick<
    AutomationSettings,
    'enabled' | 'intervalMinutes' | 'sources' | 'activeHours' | 'maxJobsPerRun' | 'dailyEmailCap' | 'autoSend' | 'paused' | 'emailWriting'
  >
>;

export type AutomationRunPhase = 'queued' | 'scraping' | 'processing' | 'done';
export type AutomationItemOutcome =
  | 'auto_sent'
  | 'queued_pending_approval'
  | 'queued_pending_email'
  | 'would_auto_send'
  | 'would_queue'
  | 'skipped'
  | 'error';

export interface AutomationRunItem {
  jobRef: string;
  title: string;
  company: string;
  score: number | null;
  outcome: AutomationItemOutcome | string;
  reason: string;
  contactEmail: string | null;
  emailVerified: boolean;
  queueId: string | null;
}

export interface AutomationRun {
  _id: string;
  startedAt: string | null;
  finishedAt: string | null;
  trigger: 'schedule' | 'manual' | null;
  status: string | null;
  summary: AutomationRunSummary | null;
  log: string[];
  phase?: AutomationRunPhase | null;
  phaseDetail?: string | null;
  dryRun?: boolean;
  updatedAt?: string | null;
  items?: AutomationRunItem[];
}

/** A run is active while it has a phase that is not "done" and has not finished. */
const RUN_STALE_MS = 10 * 60 * 1000;

export function isRunActive(run: AutomationRun | null | undefined): boolean {
  if (!run || !run.phase || run.phase === 'done' || run.finishedAt) return false;
  if (run.status === 'failed' || run.status === 'expired') return false;
  // A run that stopped reporting (crashed one-off run) is not shown as running forever.
  const last = run.updatedAt ?? run.startedAt;
  return !last || Date.now() - new Date(last).getTime() < RUN_STALE_MS;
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
  draft: { subject: string; body: string; source?: 'ai' | 'repaired' | 'template' | 'llm' | 'default'; archetype?: string } | null;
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
  | { action: 'edit_draft'; subject: string; body: string }
  | { action: 'rewrite' }
  | { action: 'research' };

/** Poll intervals (ms) used by the automation page. */
export const AUTOMATION_STATUS_POLL_MS = 15_000;
export const AUTOMATION_STATUS_ACTIVE_POLL_MS = 5_000;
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
      {
        success: boolean;
        queued: boolean;
        message: string;
        /** run: a run was already going, nothing was queued */
        alreadyRunning?: boolean;
        /** run while the worker was offline: a one-off run was started on this PC */
        started?: boolean;
        runId?: string;
      },
      AutomationCommand | void
    >({
      query: (command) => ({ url: '/automation/run', method: 'POST', body: { command: command || 'run' } }),
      invalidatesTags: ['AutomationStatus', 'AutomationSettings'],
    }),

    startAutomationWorker: builder.mutation<{ success: boolean; pid: number; message: string }, void>({
      query: () => ({ url: '/automation/worker', method: 'POST' }),
      invalidatesTags: ['AutomationStatus'],
    }),

    stopAutomationWorker: builder.mutation<
      { success: boolean; stopped: boolean; forced?: boolean; message: string },
      void
    >({
      query: () => ({ url: '/automation/worker', method: 'DELETE' }),
      invalidatesTags: ['AutomationStatus', 'AutomationSettings'],
    }),

    resolveRecruiterResults: builder.mutation<{ success: boolean; message: string }, void>({
      query: () => ({ url: '/automation/resolve', method: 'POST' }),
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
  useStartAutomationWorkerMutation,
  useStopAutomationWorkerMutation,
  useResolveRecruiterResultsMutation,
  useGetAutomationQueueQuery,
  useUpdateAutomationQueueItemMutation,
} = automationApi;
