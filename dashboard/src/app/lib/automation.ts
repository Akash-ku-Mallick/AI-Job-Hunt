import fs from 'fs';
import path from 'path';
import { execFile, spawn } from 'child_process';
import { ObjectId, type Db, type Document } from 'mongodb';
import { extractUserIdFromArgs, resolvePythonCmd } from '@/app/lib/python';

// Shared helpers for the automation worker dashboard routes.
// Field names follow docs/automation.md exactly - the Python worker reads the same documents.

export const AUTOMATION_SOURCES = ['linkedin', 'indeed', 'hirist', 'naukri', 'greenhouse'] as const;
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

export const AUTOMATION_COMMANDS = ['run', 'pause', 'resume', 'stop'] as const;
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
  /** "ai": outreach_writer writes each email (default); "template": the saved template / default text. */
  emailWriting: EmailWriting;
}

export const EMAIL_WRITING_MODES = ['ai', 'template'] as const;
export type EmailWriting = (typeof EMAIL_WRITING_MODES)[number];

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
    emailWriting: 'ai',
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
    emailWriting: (EMAIL_WRITING_MODES as readonly string[]).includes(s.emailWriting) ? (s.emailWriting as EmailWriting) : d.emailWriting,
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
  if (!(EMAIL_WRITING_MODES as readonly string[]).includes(merged.emailWriting)) {
    return { ok: false, error: `emailWriting must be one of ${EMAIL_WRITING_MODES.join(', ')}` };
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
      emailWriting: merged.emailWriting as EmailWriting,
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

// --- worker control: process helpers, stale runs, one-off runs ----------------------------------------------

export const ACTIVE_RUN_STATUSES = ['queued', 'running'];
const QUEUED_GRACE_MS = 60 * 1000;
export const COMMAND_TTL_MS = 15 * 60 * 1000;

export function isPidAlive(pid: unknown): boolean {
  const n = Number(pid);
  if (!Number.isInteger(n) || n <= 0) return false;
  try {
    process.kill(n, 0); // signal 0 only tests for existence (does not kill, also on Windows)
    return true;
  } catch (err) {
    return (err as NodeJS.ErrnoException)?.code === 'EPERM';
  }
}

function readText(file: string): string {
  try {
    return fs.readFileSync(file, 'utf8');
  } catch {
    return '';
  }
}

async function readHeartbeatState(
  db: Db,
  docId: string
): Promise<{ online: boolean; heartbeatAt: Date | null; pid: number | null }> {
  const hb = await db
    .collection<{ _id: string; updatedAt?: Date; pid?: number; stopped?: boolean }>('automation_heartbeat')
    .findOne({ _id: docId });
  const heartbeatAt = hb?.updatedAt ? new Date(hb.updatedAt) : null;
  const stopped = hb?.stopped === true;
  return {
    online: !stopped && !!heartbeatAt && Date.now() - heartbeatAt.getTime() < HEARTBEAT_STALE_MS,
    heartbeatAt,
    pid: typeof hb?.pid === 'number' ? hb.pid : null,
  };
}

function readLockPidFile(filename: string): number | null {
  const n = Number(readText(path.join(projectRoot, filename)).trim());
  return Number.isInteger(n) && n > 0 ? n : null;
}

/** Heartbeat age: the worker counts as online when it was updated less than HEARTBEAT_STALE_MS ago. */
export async function readWorkerState(
  db: Db
): Promise<{ online: boolean; heartbeatAt: Date | null; pid: number | null }> {
  return readHeartbeatState(db, 'worker');
}

/** Heartbeat age for the standalone campaigns-only scheduler (`python -m campaigns.cli loop`). */
export async function readCampaignWorkerState(
  db: Db
): Promise<{ online: boolean; heartbeatAt: Date | null; pid: number | null }> {
  return readHeartbeatState(db, 'campaign_worker');
}

/** Pid the worker wrote into .automation_worker.lock (its own python process), or null. */
export function readWorkerLockPid(): number | null {
  return readLockPidFile('.automation_worker.lock');
}

/** Pid the campaign scheduler wrote into .campaign_worker.lock, or null. */
export function readCampaignWorkerLockPid(): number | null {
  return readLockPidFile('.campaign_worker.lock');
}

/** Force-kills exactly this process and its children (Windows: taskkill /T /F). Resolves true when it did not fail. */
export function killProcessTree(pid: number): Promise<boolean> {
  return new Promise((resolve) => {
    if (!Number.isInteger(pid) || pid <= 0) return resolve(false);
    if (process.platform === 'win32') {
      execFile('taskkill', ['/PID', String(pid), '/T', '/F'], { windowsHide: true, timeout: 15_000 }, (err) =>
        resolve(!err)
      );
      return;
    }
    try {
      process.kill(pid, 'SIGKILL');
      resolve(true);
    } catch {
      resolve(false);
    }
  });
}

/**
 * Marks the user's queued/running run documents that have no live process as `abandoned` (same rule as the
 * worker's startup pass, automation/runner.py fail_stale_runs): a running run whose pid is gone, and a queued
 * run with no live pid that is older than a minute and has no unexpired command waiting for it.
 */
export async function abandonStaleRuns(db: Db, userId: ObjectId): Promise<number> {
  const runs = db.collection('automation_runs');
  const active = await runs
    .find({ userId, status: { $in: ACTIVE_RUN_STATUSES } }, { projection: { pid: 1, status: 1, updatedAt: 1, createdAt: 1 } })
    .toArray();
  if (active.length === 0) return 0;
  const waiting = new Set(
    (
      await db
        .collection('automation_commands')
        .find({ userId, consumedAt: null, createdAt: { $gte: new Date(Date.now() - COMMAND_TTL_MS) } })
        .toArray()
    )
      .map((c) => (c.runId ? String(c.runId) : ''))
      .filter(Boolean)
  );
  let n = 0;
  for (const run of active) {
    if (isPidAlive(run.pid)) continue;
    const queued = run.status === 'queued';
    if (queued) {
      const seen = new Date(run.updatedAt ?? run.createdAt ?? 0).getTime();
      if (waiting.has(String(run._id)) || Date.now() - seen < QUEUED_GRACE_MS) continue;
    }
    const now = new Date();
    const res = await runs.updateOne(
      { _id: run._id, status: { $in: ACTIVE_RUN_STATUSES } },
      {
        $set: {
          status: 'abandoned',
          phase: 'done',
          phaseDetail: queued
            ? 'Abandoned: it never started (the worker went away before picking it up)'
            : 'Abandoned: the process that ran it is gone (worker stopped or restarted)',
          finishedAt: now,
          updatedAt: now,
          ...(queued ? { neverStarted: true } : {}),
        },
      }
    );
    n += res.modifiedCount;
  }
  return n;
}

/** A run that is going now (call abandonStaleRuns first): running with a live process, or a one-off about to report. */
export async function findRunInProgress(db: Db, userId: ObjectId) {
  const runs = await db
    .collection('automation_runs')
    .find({ userId, status: { $in: ACTIVE_RUN_STATUSES } }, { projection: { status: 1, pid: 1 } })
    .toArray();
  return runs.find((r) => isPidAlive(r.pid)) ?? null;
}

/** Why a new scrape must not start now (dashboard pipeline, MCP scrape or an automation run), or null. */
export function busyReason(): string | null {
  const status = readJson(pipelineStatusFile);
  if (status && (status.status === 'Running' || status.status === 'Paused') && isPidAlive(status.pid)) {
    return `A scraper pipeline is ${String(status.status).toLowerCase()} (pid ${status.pid}). Wait for it to finish or stop it first.`;
  }
  const mcp = readJson(path.join(projectRoot, '.mcp_scrape.json'));
  if (mcp && mcp.status === 'running' && isPidAlive(mcp.pid)) {
    return `A scrape started from MCP (run ${mcp.runId}) is still running.`;
  }
  const lockPid = readText(path.join(projectRoot, '.automation_run.lock')).trim();
  if (lockPid && isPidAlive(lockPid)) return 'The automation worker is in the middle of a run. Try again when it finishes.';
  return null;
}

/** Plain spawn: detached from the dashboard, but still inside its process tree / job object on Windows. */
function spawnPlain(args: string[], logFile?: string): Promise<number> {
  return new Promise((resolve, reject) => {
    let fd: number | 'ignore' = 'ignore';
    if (logFile) {
      fs.mkdirSync(path.dirname(logFile), { recursive: true });
      fd = fs.openSync(logFile, 'a');
    }
    const uid = extractUserIdFromArgs(args);
    const child = spawn(resolvePythonCmd(), ['-u', ...args], {
      cwd: projectRoot,
      detached: true,
      windowsHide: true,
      stdio: ['ignore', fd, fd],
      env: { ...process.env, PYTHONIOENCODING: 'utf-8', ...(uid ? { JOB_HUNT_USER_ID: uid } : {}) },
    });
    if (typeof fd === 'number') fs.closeSync(fd);
    child.once('error', reject);
    child.once('spawn', () => {
      child.unref();
      resolve(child.pid ?? 0);
    });
  });
}

/**
 * Windows: starts the process through WMI (Win32_Process.Create), so its parent is the WMI service, not the
 * dashboard: stopping or restarting `next dev` (which kills its process tree / job object) does not take the worker
 * or a running automation run with it. Output goes to the log file via `cmd /c "... >> log 2>&1"`.
 * Resolves with the pid of that cmd.exe, which lives exactly as long as the python process under it (python writes
 * its own pid into the run document / heartbeat when it starts, so a stale-run check never sees a dead pid).
 */
function spawnViaWmi(args: string[], logFile?: string): Promise<number> {
  return new Promise((resolve, reject) => {
    if (logFile) fs.mkdirSync(path.dirname(logFile), { recursive: true });
    const q = (v: string) => `"${v}"`;
    const uid = extractUserIdFromArgs(args);
    const uidSet = uid ? `set JOB_HUNT_USER_ID=${uid}&& ` : '';
    const inner =
      `set PYTHONIOENCODING=utf-8&& ${uidSet}${q(resolvePythonCmd())} -u ${args.map(q).join(' ')} ` +
      (logFile ? `>> ${q(logFile)} 2>&1` : '>NUL 2>&1');
    const script =
      "$r = Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{CommandLine=$env:JH_CMDLINE; CurrentDirectory=$env:JH_CWD}; " +
      'if ($r.ReturnValue -ne 0) { exit 3 }; Write-Output $r.ProcessId';
    execFile(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-Command', script],
      {
        windowsHide: true,
        timeout: 20_000,
        env: { ...process.env, JH_CMDLINE: `cmd.exe /d /s /c "${inner}"`, JH_CWD: projectRoot },
      },
      (err, stdout) => {
        const pid = Number(String(stdout).trim().split(/\s+/).pop());
        if (err || !Number.isInteger(pid) || pid <= 0) return reject(err ?? new Error('WMI did not return a pid'));
        resolve(pid);
      }
    );
  });
}

/**
 * Spawns `python <args>` from the repo root without a console window, independent of the dashboard process
 * (on Windows through WMI, see spawnViaWmi; if that fails, or elsewhere, a detached child).
 */
export async function spawnDetached(args: string[], logFile?: string): Promise<number> {
  if (process.platform === 'win32') {
    try {
      return await spawnViaWmi(args, logFile);
    } catch (err) {
      console.warn('WMI launch failed, falling back to a plain spawn:', err);
    }
  }
  return spawnPlain(args, logFile);
}

/**
 * Starts a one-off run on this PC (what the MCP tool run_automation does when the worker is offline): creates the
 * automation_runs document, then `automation_worker.py --once --user-id <id> --run-id <run id>` detached.
 */
export async function startOneOffRun(db: Db, userId: ObjectId): Promise<{ runId: string; pid: number }> {
  const runId = new ObjectId();
  const logFile = path.join(projectRoot, 'logs', `automation_run_${runId.toString()}.log`);
  const now = new Date();
  await db.collection('automation_runs').insertOne({
    _id: runId,
    userId,
    startedAt: now,
    createdAt: now,
    updatedAt: now,
    trigger: 'manual',
    source: 'dashboard',
    mode: 'one-off',
    status: 'queued',
    phase: 'queued',
    phaseDetail: '',
    summary: { scraped: 0, qualified: 0, autoSent: 0, queued: 0, skipped: 0, errors: [] },
    items: [],
    log: [],
    dryRun: false,
    logFile,
    pid: null,
  });
  try {
    const pid = await spawnDetached(
      ['automation_worker.py', '--once', '--user-id', userId.toString(), '--run-id', runId.toString()],
      logFile
    );
    // The run records its own pid when it starts; fill it in until then.
    await db.collection('automation_runs').updateOne({ _id: runId, pid: null }, { $set: { pid } });
    return { runId: runId.toString(), pid };
  } catch (err) {
    const end = new Date();
    await db.collection('automation_runs').updateOne(
      { _id: runId },
      { $set: { status: 'failed', phase: 'done', phaseDetail: `Could not start the run: ${String(err)}`.slice(0, 300), finishedAt: end, updatedAt: end } }
    );
    throw err;
  }
}
