import { ObjectId, type Db, type Document, type Filter } from 'mongodb';

// Shared helpers for the cold-outreach campaign routes (/api/outreach/*).
// Field names follow campaigns/store.py exactly: the Python scheduler reads and writes the same documents.

export const C = {
  mailboxes: 'outreach_mailboxes',
  campaigns: 'outreach_campaigns',
  enrollments: 'outreach_enrollments',
  threads: 'outreach_threads',
  messages: 'outreach_messages',
  drafts: 'outreach_drafts',
  suppressions: 'outreach_suppressions',
  counters: 'outreach_send_counters',
  events: 'outreach_events',
  tasks: 'outreach_tasks',
  companies: 'outreach_companies',
  prospectSources: 'prospect_sources',
  prospectSourceRuns: 'prospect_source_runs',
} as const;

export const CAMPAIGN_STATUSES = ['draft', 'active', 'paused', 'completed', 'archived'] as const;
export type CampaignStatus = (typeof CAMPAIGN_STATUSES)[number];
export const ACTIVE_STATES = ['scheduled', 'awaiting_approval', 'sending', 'paused_ooo'];
export const APPROVAL_MODES = ['auto', 'review_first_n', 'review_all'] as const;
export const STEP_TYPES = ['email', 'linkedin_task'] as const;
export const AI_MODES = ['ai', 'template'] as const;
export const MAX_SELECT_ALL = 2000;
export const MAX_STEPS = 6;

export interface CampaignStep {
  stepId: string;
  type: (typeof STEP_TYPES)[number];
  delay: { days: number; hours: number; minutes: number; businessDaysOnly: boolean };
  ai: { mode: (typeof AI_MODES)[number] };
  template: { subject: string; body: string };
}

export interface CampaignSettings {
  dailyCap: number;
  timezone: string;
  window: { days: number[]; start: string; end: string };
  approval: (typeof APPROVAL_MODES)[number];
  reviewFirstN: number;
  stopOnCompanyReply: boolean;
  requireVerified: boolean;
  attachResume: boolean;
  draftLeadMinutes: number;
}

export function defaultSettings(): CampaignSettings {
  return {
    dailyCap: 25,
    timezone: 'Asia/Kolkata',
    window: { days: [1, 2, 3, 4, 5], start: '09:30', end: '18:00' },
    approval: 'review_first_n',
    reviewFirstN: 5,
    stopOnCompanyReply: true,
    requireVerified: true,
    attachResume: false,
    draftLeadMinutes: 720,
  };
}

export function defaultSteps(): CampaignStep[] {
  const step = (days: number, subject = '', body = ''): CampaignStep => ({
    stepId: new ObjectId().toHexString(),
    type: 'email',
    delay: { days, hours: 0, minutes: 0, businessDaysOnly: true },
    ai: { mode: 'ai' },
    template: { subject, body },
  });
  return [
    step(0, '{role} - {senderName}', 'Hi {firstName},\n\n'),
    step(3),
    step(4),
    step(7),
  ];
}

const num = (v: unknown, lo: number, hi: number, dflt: number) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : dflt;
};
const HM = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Validates and fills a steps array from the client. Throws Error with a readable message. */
export function normalizeSteps(input: unknown): CampaignStep[] {
  if (!Array.isArray(input) || input.length === 0) throw new Error('A campaign needs at least one step');
  if (input.length > MAX_STEPS) throw new Error(`At most ${MAX_STEPS} steps`);
  return input.map((raw: any, i: number) => {
    const type = (STEP_TYPES as readonly string[]).includes(raw?.type) ? raw.type : 'email';
    const mode = (AI_MODES as readonly string[]).includes(raw?.ai?.mode) ? raw.ai.mode : 'ai';
    const subject = String(raw?.template?.subject ?? '').slice(0, 200);
    const body = String(raw?.template?.body ?? '').slice(0, 5000);
    if (mode === 'template' && !body.trim()) throw new Error(`Step ${i + 1}: a template step needs a body`);
    return {
      stepId: typeof raw?.stepId === 'string' && raw.stepId ? raw.stepId : new ObjectId().toHexString(),
      type,
      delay: {
        days: i === 0 ? num(raw?.delay?.days, 0, 60, 0) : num(raw?.delay?.days, 0, 60, 3),
        hours: num(raw?.delay?.hours, 0, 23, 0),
        minutes: num(raw?.delay?.minutes, 0, 59, 0),
        businessDaysOnly: raw?.delay?.businessDaysOnly !== false,
      },
      ai: { mode },
      template: { subject, body },
    };
  });
}

export function normalizeSettings(input: any, base?: Partial<CampaignSettings>): CampaignSettings {
  const d = { ...defaultSettings(), ...(base || {}) };
  const s = input || {};
  const days = Array.isArray(s.window?.days)
    ? [...new Set(s.window.days.map(Number).filter((x: number) => x >= 1 && x <= 7))].sort() as number[]
    : d.window.days;
  return {
    dailyCap: num(s.dailyCap, 1, 200, d.dailyCap),
    timezone: typeof s.timezone === 'string' && s.timezone.length < 64 ? s.timezone : d.timezone,
    window: {
      days: days.length ? days : d.window.days,
      start: HM.test(s.window?.start) ? s.window.start : d.window.start,
      end: HM.test(s.window?.end) ? s.window.end : d.window.end,
    },
    approval: (APPROVAL_MODES as readonly string[]).includes(s.approval) ? s.approval : d.approval,
    reviewFirstN: num(s.reviewFirstN, 0, 100, d.reviewFirstN),
    stopOnCompanyReply: typeof s.stopOnCompanyReply === 'boolean' ? s.stopOnCompanyReply : d.stopOnCompanyReply,
    requireVerified: typeof s.requireVerified === 'boolean' ? s.requireVerified : d.requireVerified,
    attachResume: typeof s.attachResume === 'boolean' ? s.attachResume : d.attachResume,
    draftLeadMinutes: num(s.draftLeadMinutes, 0, 2880, d.draftLeadMinutes),
  };
}

// --- prospects ---------------------------------------------------------------------------------------

export interface ProspectFilters {
  search?: string;
  company?: string;
  location?: string;
  title?: string;
  list?: string;
  seniority?: string; // leadership | manager | recruiter
  companySize?: string; // bucket, from enrichment
  industry?: string;
  temperature?: 'hot' | 'medium' | 'cold';
  email?: string; // verified | any | none
  hideContacted?: boolean;
  hideInCampaign?: boolean;
}

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const SENIORITY: Record<string, string> = {
  leadership: '\\b(head|director|vp|vice president|chief|chro|cpo|founder|partner)\\b',
  manager: '\\b(manager|lead|senior|sr\\.?)\\b',
  recruiter: '\\b(recruit|talent|acquisition|sourc|hiring)',
};

export const VERIFIED_EMAIL: Filter<Document> = {
  $or: [
    { emails: { $elemMatch: { validationStatus: 'deliverable', isCatchAll: { $ne: true } } } },
    { proEmail: { $nin: ['', null] }, verificationStatus: 'deliverable', isCatchAll: { $ne: true } },
  ],
};
export const ANY_EMAIL: Filter<Document> = {
  $or: [{ 'emails.0': { $exists: true } }, { proEmail: { $nin: ['', null] } }, { linkedinEmail: { $nin: ['', null] } }],
};

/** The Mongo query for the prospect table. The same function resolves "select all matching" for enrollment. */
export async function buildProspectQuery(db: Db, userId: ObjectId, f: ProspectFilters): Promise<Filter<Document>> {
  const and: Filter<Document>[] = [];
  const rx = (v: string) => ({ $regex: esc(v.trim()), $options: 'i' });
  if (f.search?.trim()) {
    const r = rx(f.search);
    and.push({ $or: [{ firstName: r }, { lastName: r }, { company_name: r }, { job_title: r }, { proEmail: r }, { 'emails.email': r }] });
  }
  if (f.company?.trim()) and.push({ company_name: rx(f.company) });
  if (f.location?.trim()) and.push({ location: rx(f.location) });
  if (f.title?.trim()) and.push({ $or: [{ job_title: rx(f.title) }, { occupation: rx(f.title) }] });
  if (f.list?.trim()) and.push({ prospectList: f.list.trim() });
  if (f.seniority && SENIORITY[f.seniority]) and.push({ job_title: { $regex: SENIORITY[f.seniority], $options: 'i' } });
  if (f.companySize?.trim()) and.push({ companySize: f.companySize.trim() });
  if (f.industry?.trim()) and.push({ industry: rx(f.industry) });
  if (f.temperature && ['hot', 'medium', 'cold'].includes(f.temperature)) {
    and.push({ intentTemperature: f.temperature });
  }
  if (f.email === 'verified') and.push(VERIFIED_EMAIL);
  else if (f.email === 'any') and.push(ANY_EMAIL);
  else if (f.email === 'none') and.push({ $nor: [ANY_EMAIL] });
  const excluded: ObjectId[] = [];
  if (f.hideContacted) {
    const ids = await db.collection('hr_user_interactions').distinct('contactId', { userId, emailSent: { $in: [true, 'Yes'] } });
    excluded.push(...ids);
  }
  if (f.hideInCampaign) {
    const ids = await db.collection(C.enrollments).distinct('contactId', { userId, active: true });
    excluded.push(...ids);
  }
  if (excluded.length) and.push({ _id: { $nin: excluded } });
  return and.length ? { $and: and } : {};
}

export function filtersFromParams(sp: URLSearchParams): ProspectFilters {
  return {
    search: sp.get('search') || undefined,
    company: sp.get('company') || undefined,
    location: sp.get('location') || undefined,
    title: sp.get('title') || undefined,
    list: sp.get('list') || undefined,
    seniority: sp.get('seniority') || undefined,
    companySize: sp.get('companySize') || undefined,
    industry: sp.get('industry') || undefined,
    temperature: (['hot', 'medium', 'cold'].includes(sp.get('temperature') || '') ? sp.get('temperature') : undefined) as ProspectFilters['temperature'],
    email: sp.get('email') || undefined,
    hideContacted: sp.get('hideContacted') === '1',
    hideInCampaign: sp.get('hideInCampaign') === '1',
  };
}

export function emailLabel(status?: string, catchAll?: boolean): string {
  if (status === 'deliverable' && !catchAll) return 'verified';
  if (status === 'catch_all' || catchAll) return 'unverifiable';
  if (status === 'undeliverable') return 'invalid';
  return 'untested';
}

const LABEL_RANK: Record<string, number> = { verified: 0, likely: 1, untested: 2, unverifiable: 3, invalid: 9 };

/** Mirrors campaigns.engine.pick_email: the address a campaign would use, with its label. */
export function bestEmail(c: any): { email: string | null; label: string | null } {
  const opts: [number, number, string, string][] = [];
  for (const e of c.emails || []) {
    if (!e?.email) continue;
    const label = e.label || emailLabel(e.validationStatus, e.isCatchAll);
    opts.push([LABEL_RANK[label] ?? 5, e.isPrimary ? 0 : 1, e.email, label]);
  }
  for (const k of ['proEmail', 'linkedinEmail']) {
    if (c[k]) {
      const label = c.emailLabel || emailLabel(c.verificationStatus, c.isCatchAll);
      opts.push([LABEL_RANK[label] ?? 5, 2, c[k], label]);
    }
  }
  const usable = opts.filter((o) => o[3] !== 'invalid').sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  return usable.length ? { email: usable[0][2].toLowerCase(), label: usable[0][3] } : { email: null, label: null };
}

// --- serializers -------------------------------------------------------------------------------------

export function oid(v: string | null | undefined): ObjectId | null {
  return v && ObjectId.isValid(v) ? new ObjectId(v) : null;
}

/** Converts ObjectIds and Dates for JSON (recursively; Mongo documents are small here). */
export function ser<T = any>(doc: any): T {
  if (doc === null || doc === undefined) return doc;
  if (doc instanceof ObjectId) return doc.toHexString() as any;
  if (doc instanceof Date) return doc.toISOString() as any;
  if (Array.isArray(doc)) return doc.map(ser) as any;
  if (typeof doc === 'object') {
    const out: any = {};
    for (const [k, v] of Object.entries(doc)) out[k] = ser(v);
    return out;
  }
  return doc;
}

export async function campaignForUser(db: Db, userId: ObjectId, id: string) {
  const _id = oid(id);
  if (!_id) return null;
  return db.collection(C.campaigns).findOne({ _id, userId });
}
