import { baseApi } from './baseApi';

export type EmailLabel = 'verified' | 'likely' | 'untested' | 'unverifiable' | 'invalid';
export type FinderPass = 'job_post' | 'database' | 'ai' | 'background' | 'manual';
export type BackgroundState = 'none' | 'queued' | 'running' | 'done' | 'failed';

export interface DeliveryInfo {
  status: 'delivered' | 'failed' | 'deferred';
  category: 'undeliverable' | 'policy_blocked' | 'sender_blocked' | 'temporarily_unavailable' | 'unknown';
  smtpCode?: string;
  diagnostic?: string;
  provider?: string;
  lastAttemptAt?: string;
}

export interface FinderContact {
  name: string | null;
  firstName: string | null;
  title: string | null;
  email: string | null;
  phone: string | null;
  linkedinUrl: string | null;
  contactId: string | null;
  delivery?: DeliveryInfo | null;
  deliveryStatus?: string | null;
}

export interface FinderResult {
  found: boolean;
  pass: FinderPass | null;
  contact: FinderContact | null;
  emailLabel: EmailLabel | null;
  reason: string | null;
  evidence: string[] | null;
  warnings?: string[] | null;
  delivery?: DeliveryInfo | null;
  deliveryStatus?: string | null;
  company: {
    name: string | null;
    normalized: string | null;
    domain: string | null;
    domainSource: string | null;
  } | null;
  timingsMs: { pass1?: number; pass2?: number; total?: number } | null;
  background: { state: BackgroundState; taskId: string | null; what: string[] } | null;
  /** set on the copy saved on the job (jobs.recruiterFinder) */
  savedAt?: string;
}

export interface FinderTask {
  state: BackgroundState;
  what: string[];
  result: FinderResult | null;
  error: string | null;
  updatedAt: string | null;
}

export interface EmailCheckResult {
  ok: boolean;
  email: string;
  label: EmailLabel;
  provider: 'verifalia' | 'smtp' | null;
  cached: boolean;
  classification: string | null;
  status: string | null;
  flags: string[];
  reason: string;
  evidence: string[];
  saved: boolean;
  verifalia: { configured: boolean; usedToday: number; dailyCap: number; available: boolean; reason: string | null };
}

export const hrFinderApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    findRecruiter: builder.mutation<FinderResult, { jobRef: string }>({
      query: (body) => ({ url: '/hr-finder', method: 'POST', body }),
    }),
    getFinderTask: builder.query<FinderTask, string>({
      query: (id) => `/hr-finder/task?id=${encodeURIComponent(id)}`,
    }),
    checkEmail: builder.mutation<EmailCheckResult, { email: string; contactId?: string | null; jobRef?: string; force?: boolean }>({
      query: (body) => ({ url: '/hr-finder/verify', method: 'POST', body }),
      invalidatesTags: ['HRContacts'],
    }),
    addRecruiterEmail: builder.mutation<{ ok: boolean; result: FinderResult },
      { jobRef: string; email: string; name?: string; title?: string; linkedinUrl?: string; check?: boolean }>({
      query: (body) => ({ url: '/hr-finder/manual', method: 'POST', body }),
      invalidatesTags: ['HRContacts'],
    }),
  }),
});

export const { useFindRecruiterMutation, useGetFinderTaskQuery, useCheckEmailMutation, useAddRecruiterEmailMutation } = hrFinderApi;
