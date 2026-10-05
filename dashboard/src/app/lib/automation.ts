import fs from 'fs';
import path from 'path';
import type { Document } from 'mongodb';

// Shared helpers for the automation worker dashboard routes.
// Field names follow docs/automation.md exactly - the Python worker reads the same documents.

export const AUTOMATION_SOURCES = ['linkedin', 'indeed', 'hirist', 'naukri'] as const;
export type AutomationSource = (typeof AUTOMATION_SOURCES)[number];

export const QUEUE_STATUSES = [
  'pending_email',
  'pending_approval',
  'approved',
  'sending',
  'sent',
  'skipped',
  'failed',
] as const;
export type QueueStatus = (typeof QUEUE_STATUSES)[number];

export const AUTOMATION_COMMANDS = ['run', 'pause', 'resume'] as const;
export type AutomationCommand = (typeof AUTOMATION_COMMANDS)[number];

export const HEARTBEAT_STALE_MS = 2 * 60 * 1000;

export interface AutomationSettingsEditable {
  enabled: boolean;
  intervalMinutes: number;
  sources: AutomationSource[];
  activeHours: { start: string; end: string };
  maxJobsPerRun: number;
  dailyEmailCap: number;
  autoSend: { enabled: boolean; minScore: number; requireVerified: boolean };
  paused: boolean;
}

export function defaultAutomationSettings(): AutomationSettingsEditable {
  return {
    enabled: false,
    intervalMinutes: 180,
    sources: ['linkedin', 'indeed', 'naukri'],
    activeHours: { start: '09:00', end: '21:00' },
    maxJobsPerRun: 25,
    dailyEmailCap: 12,
    autoSend: { enabled: true, minScore: 85, requireVerified: true },
    paused: false,
  };
}

/** Merge a stored settings document over the defaults and strip internal fields. */
export function serializeSettings(doc: Document | null) {
  const d = defaultAutomationSettings();
  const s = doc || {};
  return {
    enabled: typeof s.enabled === 'boolean' ? s.enabled : d.enabled,
    intervalMinutes: typeof s.intervalMinutes === 'number' ? s.intervalMinutes : d.intervalMinutes,
    sources: Array.isArray(s.sources) ? s.sources : d.sources,
    activeHours: { ...d.activeHours, ...(s.activeHours || {}) },
    maxJobsPerRun: typeof s.maxJobsPerRun === 'number' ? s.maxJobsPerRun : d.maxJobsPerRun,
    dailyEmailCap: typeof s.dailyEmailCap === 'number' ? s.dailyEmailCap : d.dailyEmailCap,
    autoSend: { ...d.autoSend, ...(s.autoSend || {}) },
    paused: typeof s.paused === 'boolean' ? s.paused : d.paused,
    lastRunAt: s.lastRunAt ?? null,
    nextRunAt: s.nextRunAt ?? null,
    lastRunStatus: s.lastRunStatus ?? null,
    lastRunSummary: s.lastRunSummary ?? null,
    updatedAt: s.updatedAt ?? null,
  };
}

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
const isInt = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v);

/**
 * Validate a full settings payload from the client. Only editable fields are accepted;
 * lastRun*, nextRunAt and telegramOffset are never taken from the client.
 */
export function validateSettings(
  body: unknown
): { ok: true; value: AutomationSettingsEditable } | { ok: false; error: string } {
  if (!body || typeof body !== 'object') return { ok: false, error: 'Invalid body' };
  const merged: Document = { ...defaultAutomationSettings(), ...(body as Document) };

  if (typeof merged.enabled !== 'boolean') return { ok: false, error: 'enabled must be a boolean' };
  if (typeof merged.paused !== 'boolean') return { ok: false, error: 'paused must be a boolean' };
  if (!isInt(merged.intervalMinutes) || merged.intervalMinutes < 30 || merged.intervalMinutes > 7 * 24 * 60) {
    return { ok: false, error: 'intervalMinutes must be an integer >= 30' };
  }
  if (
    !Array.isArray(merged.sources) ||
    merged.sources.length === 0 ||
    !merged.sources.every((s: unknown) => typeof s === 'string' && (AUTOMATION_SOURCES as readonly string[]).includes(s))
  ) {
    return { ok: false, error: `sources must be a non-empty subset of ${AUTOMATION_SOURCES.join(', ')}` };
  }
  const ah = merged.activeHours;
  if (!ah || typeof ah !== 'object' || !HHMM.test(ah.start) || !HHMM.test(ah.end)) {
    return { ok: false, error: 'activeHours.start/end must be HH:MM' };
  }
  if (!isInt(merged.maxJobsPerRun) || merged.maxJobsPerRun < 1 || merged.maxJobsPerRun > 50) {
    return { ok: false, error: 'maxJobsPerRun must be between 1 and 50' };
  }
  if (!isInt(merged.dailyEmailCap) || merged.dailyEmailCap < 1 || merged.dailyEmailCap > 50) {
    return { ok: false, error: 'dailyEmailCap must be between 1 and 50' };
  }
  const as = merged.autoSend;
  if (
    !as ||
    typeof as !== 'object' ||
    typeof as.enabled !== 'boolean' ||
    typeof as.requireVerified !== 'boolean' ||
    typeof as.minScore !== 'number' ||
    !Number.isFinite(as.minScore) ||
    as.minScore < 50 ||
    as.minScore > 100
  ) {
    return { ok: false, error: 'autoSend must be {enabled, minScore 50-100, requireVerified}' };
  }

  return {
    ok: true,
    value: {
      enabled: merged.enabled,
      paused: merged.paused,
      intervalMinutes: merged.intervalMinutes,
      sources: Array.from(new Set(merged.sources as AutomationSource[])),
      activeHours: { start: ah.start, end: ah.end },
      maxJobsPerRun: merged.maxJobsPerRun,
      dailyEmailCap: merged.dailyEmailCap,
      autoSend: { enabled: as.enabled, minScore: as.minScore, requireVerified: as.requireVerified },
    },
  };
}

export function serializeQueueItem(doc: Document) {
  return {
    _id: doc._id.toString(),
    jobRef: doc.jobRef ?? '',
    title: doc.title ?? '',
    company: doc.company ?? '',
    location: doc.location ?? '',
    score: typeof doc.score === 'number' ? doc.score : null,
    status: doc.status,
    contactEmail: doc.contactEmail ?? null,
    contactName: doc.contactName ?? null,
    emailVerified: !!doc.emailVerified,
    draft: doc.draft ?? null,
    resumeUrl: doc.resumeUrl ?? null,
    reason: doc.reason ?? '',
    createdAt: doc.createdAt ?? null,
    updatedAt: doc.updatedAt ?? null,
    sentAt: doc.sentAt ?? null,
    error: doc.error ?? null,
  };
}

const str = (v: unknown): string => (v == null ? '' : typeof v === 'string' ? v : String(v));

/** Last 50 per-job results of a run, with every value reduced to a plain string/number/boolean. */
export function serializeRunItems(items: unknown) {
  if (!Array.isArray(items)) return [];
  return items.slice(-50).map((raw) => {
    const it = (raw && typeof raw === 'object' ? raw : {}) as Document;
    return {
      jobRef: str(it.jobRef),
      title: str(it.title),
      company: str(it.company),
      score: typeof it.score === 'number' ? it.score : null,
      outcome: str(it.outcome),
      reason: str(it.reason),
      contactEmail: it.contactEmail ? str(it.contactEmail) : null,
      emailVerified: !!it.emailVerified,
      queueId: it.queueId ? str(it.queueId) : null,
    };
  });
}

export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const projectRoot = path.join(process.cwd(), '..');
export const pipelineStatusFile = path.join(projectRoot, '.pipeline_status.json');
export const pipelineAuthFile = path.join(projectRoot, '.pipeline_auth.json');

function readJson(file: string): Document | null {
  try {
    if (fs.existsSync(file)) return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    // ignore unreadable / partially written file
  }
  return null;
}

function providersFrom(data: Document | null): string[] {
  if (!data) return [];
  if (Array.isArray(data.authRequired)) {
    return data.authRequired.filter((p: unknown): p is string => typeof p === 'string');
  }
  return [];
}

/**
 * Providers that need a manual re-login, read from `.pipeline_status.json` (`authRequired`,
 * `authMessage`) and the optional `.pipeline_auth.json` sidecar (`authRequired`, `message`)
 * in the repository root.
 */
export function readAuthRequired(): { authRequired: string[]; authMessage: string | null } {
  const status = readJson(pipelineStatusFile);
  const sidecar = readJson(pipelineAuthFile);
  const set = new Set<string>([...providersFrom(status), ...providersFrom(sidecar)].map((p) => p.toLowerCase()));
  const message =
    (sidecar && typeof sidecar.message === 'string' && sidecar.message) ||
    (status && typeof status.authMessage === 'string' && status.authMessage) ||
    (status && typeof status.message === 'string' && set.size > 0 && status.message) ||
    null;
  return { authRequired: Array.from(set), authMessage: message };
}
