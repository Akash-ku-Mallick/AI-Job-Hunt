import { NextResponse } from 'next/server';
import { ObjectId } from 'mongodb';
import { requireAuth, unauthorizedResponse } from '@/app/lib/auth';
import { getDb } from '@/app/lib/db';
import { runPythonJson } from '@/app/lib/python';
import { C, defaultSettings, defaultSteps, normalizeSettings, normalizeSteps, ser } from '@/app/lib/outreach';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const auth = await requireAuth(request);
  if (auth.errorResponse || !auth.user) return auth.errorResponse ?? unauthorizedResponse();
  try {
    const db = await getDb();
    if (!db) return NextResponse.json({ campaigns: [] });
    const userId = new ObjectId(auth.user.userId);
    const includeArchived = new URL(request.url).searchParams.get('archived') === '1';
    const campaigns = await db.collection(C.campaigns)
      .find({ userId, ...(includeArchived ? {} : { status: { $ne: 'archived' } }) })
      .sort({ createdAt: -1 }).toArray();
    const counts = await db.collection(C.enrollments).aggregate([
      { $match: { userId, campaignId: { $in: campaigns.map((c) => c._id) } } },
      { $group: { _id: { c: '$campaignId', s: '$state' }, n: { $sum: 1 } } },
    ]).toArray();
    const byCampaign: Record<string, Record<string, number>> = {};
    for (const r of counts) {
      const k = String(r._id.c);
      byCampaign[k] = byCampaign[k] || {};
      byCampaign[k][r._id.s] = r.n;
    }
    return NextResponse.json(ser({
      campaigns: campaigns.map((c) => ({ ...c, states: byCampaign[String(c._id)] || {} })),
    }));
  } catch (error) {
    console.error('list campaigns failed:', error);
    return NextResponse.json({ error: 'Failed to load campaigns' }, { status: 500 });
  }
}

/** Creates a campaign (status draft) bound to the user's sender mailbox. */
export async function POST(request: Request) {
  const auth = await requireAuth(request);
  if (auth.errorResponse || !auth.user) return auth.errorResponse ?? unauthorizedResponse();
  try {
    const body = await request.json().catch(() => ({}));
    const name = String(body?.name || '').trim().slice(0, 120);
    if (!name) return NextResponse.json({ error: 'Name is required' }, { status: 400 });
    const db = await getDb();
    if (!db) return NextResponse.json({ error: 'Database unavailable' }, { status: 503 });
    const userId = new ObjectId(auth.user.userId);
    let steps, settings;
    try {
      steps = body?.steps ? normalizeSteps(body.steps) : defaultSteps();
      settings = normalizeSettings(body?.settings, defaultSettings());
    } catch (e: any) {
      return NextResponse.json({ error: e.message }, { status: 400 });
    }
    // the mailbox document is created by Python (same rules as sending); no email settings -> no mailbox yet
    let mailboxId: ObjectId | null = null;
    try {
      const res = await runPythonJson<{ success: boolean; mailbox?: { _id: string } }>(
        ['-m', 'campaigns.cli', 'mailbox', '--user-id', auth.user.userId], 60_000);
      if (res.success && res.mailbox?._id) mailboxId = new ObjectId(res.mailbox._id);
    } catch {
      /* the campaign can still be drafted; activation checks again */
    }
    const now = new Date();
    const doc = {
      userId, name, status: 'draft', mailboxId,
      goal: { role: String(body?.goal?.role || '').slice(0, 120), pitch: String(body?.goal?.pitch || '').slice(0, 2000) },
      steps, settings, stats: {}, createdAt: now, updatedAt: now,
    };
    const { insertedId } = await db.collection(C.campaigns).insertOne(doc);
    return NextResponse.json(ser({ campaign: { ...doc, _id: insertedId } }), { status: 201 });
  } catch (error) {
    console.error('create campaign failed:', error);
    return NextResponse.json({ error: 'Failed to create campaign' }, { status: 500 });
  }
}
