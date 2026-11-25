import { requireAuth, unauthorizedResponse } from '@/app/lib/auth';
import { NextResponse } from 'next/server';
import { ObjectId } from 'mongodb';
import { getDb } from '@/app/lib/db';
import {
  HEARTBEAT_STALE_MS,
  QUEUE_STATUSES,
  abandonStaleRuns,
  readAuthRequired,
  serializeRunItems,
  serializeSettings,
} from '@/app/lib/automation';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const authCheck = await requireAuth(request);
  if (authCheck.errorResponse || !authCheck.user) return authCheck.errorResponse ?? unauthorizedResponse();

  const { authRequired, authMessage } = readAuthRequired();

  try {
    const db = await getDb();
    if (!db) {
      return NextResponse.json({
        settings: serializeSettings(null),
        workerOnline: false,
        heartbeatAt: null,
        lastRun: null,
        todaySent: 0,
        todaySentBreakdown: { queue: 0, auto: 0 },
        queueCounts: {},
        authRequired,
        authMessage,
        dbConnected: false,
      });
    }

    const userId = new ObjectId(authCheck.user.userId);
    const startOfDay = new Date();
    startOfDay.setHours(0, 0, 0, 0);

    // Runs left queued/running with no live process (stopped worker, second "Run now") are closed first.
    await abandonStaleRuns(db, userId).catch((err) => console.error('abandonStaleRuns failed:', err));

    const [settingsDoc, heartbeat, lastRunDoc, countsAgg, queueSentToday, todayRuns] = await Promise.all([
      db.collection('automation_settings').findOne({ userId }),
      db
        .collection<{ _id: string; updatedAt?: Date; pid?: number; version?: string }>('automation_heartbeat')
        .findOne({ _id: 'worker' }),
      // The latest run that actually ran (not one that stayed queued, was skipped, expired or never started).
      db
        .collection('automation_runs')
        .find({
          userId,
          neverStarted: { $ne: true },
          $or: [
            { status: { $in: ['running', 'ok', 'error', 'auth_required', 'cancelled', 'abandoned', 'failed'] } },
            { status: 'queued', pid: { $ne: null } },
          ],
        })
        .sort({ startedAt: -1 })
        .limit(1)
        .next(),
      db
        .collection('automation_queue')
        .aggregate<{ _id: string; count: number }>([
          { $match: { userId } },
          { $group: { _id: '$status', count: { $sum: 1 } } },
        ])
        .toArray(),
      db.collection('automation_queue').countDocuments({ userId, status: 'sent', sentAt: { $gte: startOfDay } }),
      db
        .collection('automation_runs')
        .find({ userId, startedAt: { $gte: startOfDay }, dryRun: { $ne: true } }, { projection: { 'summary.autoSent': 1 } })
        .toArray(),
    ]);

    const heartbeatAt: Date | null = heartbeat?.updatedAt ? new Date(heartbeat.updatedAt) : null;
    const workerOnline = !!heartbeatAt && Date.now() - heartbeatAt.getTime() < HEARTBEAT_STALE_MS;

    const queueCounts: Record<string, number> = Object.fromEntries(QUEUE_STATUSES.map((s) => [s, 0]));
    for (const row of countsAgg) {
      if (row._id) queueCounts[row._id] = row.count;
    }

    // Every sent email (auto or approved) is a queue item with status "sent", so the queue is the only
    // source for todaySent and the daily cap. Run summaries' autoSent is shown as a breakdown only.
    const autoSentToday = todayRuns.reduce((sum, r) => sum + (Number(r.summary?.autoSent) || 0), 0);

    const lastRun = lastRunDoc
      ? {
          _id: lastRunDoc._id.toString(),
          startedAt: lastRunDoc.startedAt ?? null,
          finishedAt: lastRunDoc.finishedAt ?? null,
          trigger: lastRunDoc.trigger ?? null,
          status: lastRunDoc.status ?? null,
          summary: lastRunDoc.summary ?? null,
          phase: typeof lastRunDoc.phase === 'string' ? lastRunDoc.phase : null,
          phaseDetail: typeof lastRunDoc.phaseDetail === 'string' ? lastRunDoc.phaseDetail : null,
          dryRun: !!lastRunDoc.dryRun,
          updatedAt: lastRunDoc.updatedAt ?? null,
          items: serializeRunItems(lastRunDoc.items),
          log: Array.isArray(lastRunDoc.log) ? lastRunDoc.log.slice(-30) : [],
        }
      : null;

    return NextResponse.json({
      settings: serializeSettings(settingsDoc),
      workerOnline,
      heartbeatAt,
      workerVersion: heartbeat?.version ?? null,
      lastRun,
      todaySent: queueSentToday,
      todaySentBreakdown: { queue: queueSentToday, auto: autoSentToday },
      queueCounts,
      authRequired,
      authMessage,
      dbConnected: true,
    });
  } catch (error) {
    console.error('Error reading automation status:', error);
    return NextResponse.json({ error: 'Failed to read automation status' }, { status: 500 });
  }
}
