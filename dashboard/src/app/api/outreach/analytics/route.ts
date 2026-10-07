import { NextResponse } from 'next/server';
import { ObjectId } from 'mongodb';
import { requireAuth, unauthorizedResponse } from '@/app/lib/auth';
import { getDb } from '@/app/lib/db';
import { ACTIVE_STATES, C, oid, ser } from '@/app/lib/outreach';

export const dynamic = 'force-dynamic';

const TYPES = ['enrolled', 'sent', 'bounced', 'replied', 'positive', 'unsubscribed', 'ooo', 'reply_sent'];

/** Funnel, daily series, per-step and per-campaign numbers from outreach_events. ?days=30&campaignId= */
export async function GET(request: Request) {
  const auth = await requireAuth(request);
  if (auth.errorResponse || !auth.user) return auth.errorResponse ?? unauthorizedResponse();
  try {
    const sp = new URL(request.url).searchParams;
    const days = Math.min(365, Math.max(1, parseInt(sp.get('days') || '30', 10) || 30));
    const tz = sp.get('tz') || 'Asia/Kolkata';
    const db = await getDb();
    if (!db) return NextResponse.json({ totals: {}, daily: [], steps: [], campaigns: [], labels: {} });
    const userId = new ObjectId(auth.user.userId);
    const campaignId = oid(sp.get('campaignId'));
    const since = new Date(Date.now() - days * 86400_000);
    const match: Record<string, unknown> = { userId, at: { $gte: since }, type: { $in: TYPES }, ...(campaignId ? { campaignId } : {}) };
    const ev = db.collection(C.events);
    const [totals, daily, steps, labels, campaigns, activeNow, mailbox] = await Promise.all([
      ev.aggregate([{ $match: match }, { $group: { _id: '$type', n: { $sum: 1 } } }]).toArray(),
      ev.aggregate([
        { $match: { ...match, type: { $in: ['sent', 'replied', 'bounced'] } } },
        { $group: { _id: { d: { $dateToString: { format: '%Y-%m-%d', date: '$at', timezone: tz } }, t: '$type' }, n: { $sum: 1 } } },
      ]).toArray(),
      ev.aggregate([
        { $match: { ...match, type: { $in: ['sent', 'replied', 'positive'] } } },
        { $group: { _id: { s: { $ifNull: ['$meta.stepIndex', 0] }, t: '$type' }, n: { $sum: 1 } } },
      ]).toArray(),
      ev.aggregate([
        { $match: { ...match, type: 'replied' } }, { $group: { _id: '$meta.label', n: { $sum: 1 } } },
      ]).toArray(),
      db.collection(C.campaigns).find({ userId, status: { $ne: 'archived' }, ...(campaignId ? { _id: campaignId } : {}) },
        { projection: { name: 1, status: 1, stats: 1, settings: 1, createdAt: 1 } }).sort({ createdAt: -1 }).toArray(),
      db.collection(C.enrollments).countDocuments({ userId, state: { $in: ACTIVE_STATES }, ...(campaignId ? { campaignId } : {}) }),
      db.collection(C.mailboxes).findOne({ userId }, { projection: { email: 1, limits: 1, timezone: 1, send: 1, sync: 1 } }),
    ]);

    const t: Record<string, number> = Object.fromEntries(TYPES.map((k) => [k, 0]));
    for (const r of totals) t[r._id] = r.n;
    const delivered = Math.max(0, t.sent - t.bounced);

    const dayMap = new Map<string, { date: string; sent: number; replied: number; bounced: number }>();
    for (let i = days - 1; i >= 0; i--) {
      const d = new Date(Date.now() - i * 86400_000).toLocaleDateString('en-CA', { timeZone: tz });
      dayMap.set(d, { date: d, sent: 0, replied: 0, bounced: 0 });
    }
    for (const r of daily) {
      const row = dayMap.get(r._id.d);
      if (row) (row as any)[r._id.t] = r.n;
    }
    const stepRows: Record<number, { step: number; sent: number; replied: number; positive: number }> = {};
    for (const r of steps) {
      const s = Number(r._id.s) || 0;
      stepRows[s] = stepRows[s] || { step: s, sent: 0, replied: 0, positive: 0 };
      (stepRows[s] as any)[r._id.t] = r.n;
    }

    let sentToday = 0;
    if (mailbox) {
      const day = new Date().toLocaleDateString('en-CA', { timeZone: mailbox.timezone || tz });
      const c = await db.collection(C.counters).findOne({ _id: `mbx:${mailbox._id}:${day}` as any });
      sentToday = c?.count || 0;
    }
    const rate = (a: number, b: number) => (b ? Math.round((a / b) * 1000) / 10 : 0);
    return NextResponse.json(ser({
      days,
      totals: { ...t, delivered, activeNow },
      rates: { reply: rate(t.replied, delivered), positive: rate(t.positive, delivered), bounce: rate(t.bounced, t.sent) },
      daily: [...dayMap.values()],
      steps: Object.values(stepRows).sort((a, b) => a.step - b.step),
      labels: Object.fromEntries(labels.map((l) => [l._id || 'other', l.n])),
      campaigns,
      mailbox: mailbox ? { email: mailbox.email, dailyCap: mailbox.limits?.dailyCap ?? 40, sentToday,
        lastSyncAt: mailbox.sync?.lastSyncAt || null, syncError: mailbox.sync?.lastError || null } : null,
    }));
  } catch (error) {
    console.error('outreach analytics failed:', error);
    return NextResponse.json({ error: 'Failed to load analytics' }, { status: 500 });
  }
}
