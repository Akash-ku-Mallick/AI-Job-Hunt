import { baseApi } from './baseApi';

export type EmailLabel = 'verified' | 'likely' | 'untested' | 'unverifiable' | 'invalid';
export type FinderPass = 'job_post' | 'database' | 'ai' | 'background';
export type BackgroundState = 'none' | 'queued' | 'running' | 'done' | 'failed';

export interface FinderContact {
  name: string | null;
  firstName: string | null;
  title: string | null;
  email: string | null;
  phone: string | null;
  linkedinUrl: string | null;
  contactId: string | null;
}

export interface FinderResult {
  found: boolean;
  pass: FinderPass | null;
  contact: FinderContact | null;
  emailLabel: EmailLabel | null;
  reason: string | null;
  evidence: string[] | null;
  company: {
    name: string | null;
    normalized: string | null;
    domain: string | null;
    domainSource: string | null;
  } | null;
  timingsMs: { pass1?: number; pass2?: number; total?: number } | null;
  background: { state: BackgroundState; taskId: string | null; what: string[] } | null;
}

export interface FinderTask {
  state: BackgroundState;
  what: string[];
  result: FinderResult | null;
  error: string | null;
  updatedAt: string | null;
}

export const hrFinderApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    findRecruiter: builder.mutation<FinderResult, { jobRef: string }>({
      query: (body) => ({ url: '/hr-finder', method: 'POST', body }),
    }),
    getFinderTask: builder.query<FinderTask, string>({
      query: (id) => `/hr-finder/task?id=${encodeURIComponent(id)}`,
    }),
  }),
});

export const { useFindRecruiterMutation, useGetFinderTaskQuery } = hrFinderApi;
