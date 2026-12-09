import path from 'path';
import { ObjectId, type Db, type Document } from 'mongodb';
import { isPidAlive, spawnDetached } from '@/app/lib/automation';
import { C } from '@/app/lib/outreach';
import { projectRoot } from '@/app/lib/python';

const STALE_RUN_MS = 6 * 60 * 1000;

export type ProspectSourceType = 'people_search' | 'post_engagers' | 'hiring_companies';
export type ScheduleInterval = 'manual' | 'daily' | 'weekly';

export function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  const n = Number(value);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n))) : fallback;
}

export function validateLinkedInUrlForType(raw: string, sourceType: ProspectSourceType): string | null {
  if (sourceType === 'hiring_companies') return null;
  const trimmed = raw.trim();
  if (!trimmed) {
    return sourceType === 'post_engagers'
      ? 'Please paste a LinkedIn post or feed URL.'
      : 'Please paste a LinkedIn people search URL.';
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return 'Please provide a valid full https://linkedin.com/... URL.';
  }
  const host = parsed.hostname.toLowerCase();
  if (host !== 'linkedin.com' && !host.endsWith('.linkedin.com')) {
    return 'URL must be on linkedin.com.';
  }
  const pathname = parsed.pathname.toLowerCase();
  if (sourceType === 'people_search') {
    if (pathname.startsWith('/in/') || pathname.startsWith('/jobs/')) {
      return 'People search expects a LinkedIn search results URL (/search/results/people/ or /sales/), not a single profile or job URL.';
    }
  } else if (sourceType === 'post_engagers') {
    if (pathname.startsWith('/in/') || pathname.startsWith('/jobs/')) {
      return 'Post engagers expects a LinkedIn post or feed URL (/posts/ or /feed/update/), not a profile or job URL.';
    }
  }
  return null;
}

export function computeNextRunAt(interval: ScheduleInterval, base = new Date()): Date | null {
  if (interval === 'daily') return new Date(base.getTime() + 24 * 60 * 60 * 1000);
  if (interval === 'weekly') return new Date(base.getTime() + 7 * 24 * 60 * 60 * 1000);
  return null;
}

/** Closes orphaned prospect scraper runs when their detached process died or stopped updating. */
export async function recoverStaleProspectRuns(db: Db, userId: ObjectId): Promise<void> {
  const running = await db
    .collection(C.prospectSourceRuns)
    .find({ userId, status: 'running' })
    .toArray();

  const now = new Date();
  for (const r of running) {
    const refTime = new Date(r.updatedAt || r.startedAt || now).getTime();
    const ageMs = now.getTime() - refTime;
    const pidAlive = typeof r.pid === 'number' && r.pid > 0 ? isPidAlive(r.pid) : null;

    if ((pidAlive === false && ageMs > 5_000) || ageMs > STALE_RUN_MS) {
      await db.collection(C.prospectSourceRuns).updateOne(
        { _id: r._id, status: 'running' },
        {
          $set: {
            status: 'failed',
            stage: 'failed',
            error: 'Run timed out or process exited before completion.',
            finishedAt: now,
            updatedAt: now,
          },
        }
      );
    }
  }
}

/** Spawns a detached Python SmartList scraper run and returns immediately so HTTP never times out. */
export async function startProspectSourceRun(
  db: Db,
  userId: ObjectId,
  source: Document
): Promise<{
  runId: string;
  pid: number | null;
  started: boolean;
  alreadyRunning?: boolean;
  busySourceName?: string;
}> {
  await recoverStaleProspectRuns(db, userId);

  // Prevent concurrent browser-act collisions on the shared `linkedin-session`
  const existing = await db
    .collection(C.prospectSourceRuns)
    .findOne({ userId, status: 'running' });

  if (existing) {
    return {
      runId: existing._id.toHexString(),
      pid: typeof existing.pid === 'number' ? existing.pid : null,
      started: false,
      alreadyRunning: true,
      busySourceName: typeof existing.sourceName === 'string' ? existing.sourceName : undefined,
    };
  }

  const runId = new ObjectId();
  const now = new Date();
  const logFile = path.join(projectRoot, 'logs', 'prospect_scraper.log');

  await db.collection(C.prospectSourceRuns).insertOne({
    _id: runId,
    userId,
    sourceId: source._id,
    sourceName: source.name,
    sourceType: source.sourceType,
    status: 'running',
    stage: 'init',
    pid: null,
    scraped: 0,
    inserted: 0,
    updated: 0,
    emailsVerified: 0,
    hot: 0,
    medium: 0,
    cold: 0,
    enrolled: 0,
    events: [
      {
        ts: Math.floor(now.getTime() / 1000),
        seq: 1,
        stage: 'init',
        action: 'started',
        workerId: 'collector-bot',
        message: `Launching LinkedIn capture for ${source.name}...`,
        meta: {
          sources: ['linkedin'],
          autoApply: Boolean(source.autoEnrollCampaignId),
          workers: 3,
        },
      },
    ],
    logLines: [`[${source.name}] Launching detached LinkedIn prospect scraper...`],
    startedAt: now,
    updatedAt: now,
  });

  try {
    const pid = await spawnDetached(
      [
        '-m',
        'campaigns.prospect_scraper',
        'run-source',
        '--user-id',
        userId.toHexString(),
        '--source-id',
        source._id.toHexString(),
        '--run-id',
        runId.toHexString(),
      ],
      logFile
    );
    await db
      .collection(C.prospectSourceRuns)
      .updateOne({ _id: runId, pid: null }, { $set: { pid, updatedAt: new Date() } });

    return { runId: runId.toHexString(), pid, started: true };
  } catch (err) {
    const end = new Date();
    await db.collection(C.prospectSourceRuns).updateOne(
      { _id: runId },
      {
        $set: {
          status: 'failed',
          stage: 'failed',
          error: `Could not start scraper process: ${String(err)}`.slice(0, 300),
          finishedAt: end,
          updatedAt: end,
        },
      }
    );
    throw err;
  }
}
