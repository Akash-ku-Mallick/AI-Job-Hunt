import { NextResponse } from 'next/server';
import { ObjectId } from 'mongodb';
import { requireAuth, unauthorizedResponse } from '@/app/lib/auth';
import { getDb } from '@/app/lib/db';
import { runPythonJson } from '@/app/lib/python';
import { C, ser } from '@/app/lib/outreach';

export const dynamic = 'force-dynamic';

/** The user's sender mailbox (created on first use from the Profile email settings) with today's usage. */
export async function GET(request: Request) {
  const auth = await requireAuth(request);
  if (auth.errorResponse || !auth.user) return auth.errorResponse ?? unauthorizedResponse();
  try {
    const res = await runPythonJson<{ success: boolean; mailbox?: any; error?: string }>(
      ['-m', 'campaigns.cli', 'mailbox', '--user-id', auth.user.userId], 60_000).catch((e): { success: boolean; mailbox?: any; error?: string } => ({ success: false, error: String(e?.message || e) }));
    if (!res.success || !res.mailbox) return NextResponse.json({ mailbox: null, error: res.error });
    const db = await getDb();
    const m = res.mailbox;
    let sentToday = 0;
    let sync = null;
    if (db) {
      const day = new Date().toLocaleDateString('en-CA', { timeZone: m.timezone || 'Asia/Kolkata' });
      sentToday = (await db.collection(C.counters).findOne({ _id: `mbx:${m._id}:${day}` as any }))?.count || 0;
      sync = (await db.collection(C.mailboxes).findOne({ _id: new ObjectId(m._id) }, { projection: { sync: 1 } }))?.sync || null;
    }
    return NextResponse.json(ser({ mailbox: { ...m, sentToday, sync: sync && { lastSyncAt: sync.lastSyncAt, lastError: sync.lastError } } }));
  } catch (error) {
    console.error('get mailbox failed:', error);
    return NextResponse.json({ error: 'Failed to load mailbox' }, { status: 500 });
  }
}

/** { dailyCap, minGapSec, maxGapSec, timezone, status: 'active' | 'paused' } */
export async function PATCH(request: Request) {
  const auth = await requireAuth(request);
  if (auth.errorResponse || !auth.user) return auth.errorResponse ?? unauthorizedResponse();
  try {
    const body = await request.json().catch(() => ({}));
    const db = await getDb();
    if (!db) return NextResponse.json({ error: 'Database unavailable' }, { status: 503 });
    const userId = new ObjectId(auth.user.userId);
    const m = await db.collection(C.mailboxes).findOne({ userId });
    if (!m) return NextResponse.json({ error: 'No mailbox yet: set up your email on the Profile page' }, { status: 404 });
    const n = (v: unknown, lo: number, hi: number) => {
      const x = Number(v);
      return Number.isFinite(x) ? Math.min(hi, Math.max(lo, Math.round(x))) : undefined;
    };
    const set: Record<string, unknown> = {};
    const cap = n(body.dailyCap, 1, 500);
    const lo = n(body.minGapSec, 0, 3600);
    const hi = n(body.maxGapSec, 0, 7200);
    if (cap !== undefined) set['limits.dailyCap'] = cap;
    if (lo !== undefined) set['limits.minGapSec'] = lo;
    if (hi !== undefined) set['limits.maxGapSec'] = Math.max(hi, lo ?? m.limits?.minGapSec ?? 0);
    if (typeof body.timezone === 'string' && body.timezone.length < 64) set.timezone = body.timezone;
    if (['active', 'paused'].includes(body.status)) set.status = body.status;
    if (!Object.keys(set).length) return NextResponse.json({ error: 'Nothing to change' }, { status: 400 });
    await db.collection(C.mailboxes).updateOne({ _id: m._id }, { $set: set });
    const updated = await db.collection(C.mailboxes).findOne({ _id: m._id }, { projection: { sync: 0, send: 0 } });
    return NextResponse.json(ser({ mailbox: updated }));
  } catch (error) {
    console.error('update mailbox failed:', error);
    return NextResponse.json({ error: 'Failed to update mailbox' }, { status: 500 });
  }
}
