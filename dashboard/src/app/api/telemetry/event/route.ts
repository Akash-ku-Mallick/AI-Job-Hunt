import { NextResponse } from 'next/server';
import { ObjectId } from 'mongodb';
import { getDb } from '@/app/lib/db';
import { requireAuth, unauthorizedResponse } from '@/app/lib/auth';

let ttlEnsured = false;

export async function POST(request: Request) {
  const { user, errorResponse } = await requireAuth(request);
  if (errorResponse || !user) return errorResponse ?? unauthorizedResponse();

  try {
    const db = await getDb();
    if (!db) return NextResponse.json({ success: true });

    if (!ttlEnsured) {
      ttlEnsured = true;
      db.collection('user_behavior_events')
        .createIndex({ at: 1 }, { expireAfterSeconds: 180 * 86400 })
        .catch(() => {});
      db.collection('user_behavior_events')
        .createIndex({ userId: 1, at: -1 })
        .catch(() => {});
    }

    const body = await request.json().catch(() => ({}));
    const rawEvents = Array.isArray(body?.events) ? body.events.slice(0, 20) : [body];
    const now = new Date();
    const uid = ObjectId.isValid(user.userId) ? new ObjectId(user.userId) : null;
    if (!uid) return NextResponse.json({ success: true });

    const docs = rawEvents
      .filter((e: any) => e && typeof e.event === 'string' && e.event.trim())
      .map((e: any) => ({
        userId: uid,
        sessionId: user.sid || null,
        event: String(e.event).trim().slice(0, 64),
        route: typeof e.route === 'string' ? e.route.slice(0, 120) : '',
        durationMs: typeof e.durationMs === 'number' && Number.isFinite(e.durationMs)
          ? Math.max(0, Math.min(3_600_000, Math.round(e.durationMs)))
          : undefined,
        meta: e.meta && typeof e.meta === 'object' ? {
          source: typeof e.meta.source === 'string' ? e.meta.source.slice(0, 32) : undefined,
          errorCode: typeof e.meta.errorCode === 'string' ? e.meta.errorCode.slice(0, 64) : undefined,
          action: typeof e.meta.action === 'string' ? e.meta.action.slice(0, 48) : undefined,
        } : {},
        at: now,
      }));

    if (docs.length > 0) {
      await db.collection('user_behavior_events').insertMany(docs);
      await db.collection('users').updateOne({ _id: uid }, { $set: { lastActiveAt: now } });
    }

    return NextResponse.json({ success: true, recorded: docs.length });
  } catch (err) {
    console.warn('Telemetry ingest skipped:', err);
    return NextResponse.json({ success: true });
  }
}
