import { NextResponse } from 'next/server';
import { ObjectId } from 'mongodb';
import { requireAuth, unauthorizedResponse } from '@/app/lib/auth';
import { getDb } from '@/app/lib/db';
import { ACTIVE_STATES, C, campaignForUser, oid, ser } from '@/app/lib/outreach';

export const dynamic = 'force-dynamic';

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAuth(request);
  if (auth.errorResponse || !auth.user) return auth.errorResponse ?? unauthorizedResponse();
  try {
    const { id } = await params;
    const sp = new URL(request.url).searchParams;
    const page = Math.max(1, parseInt(sp.get('page') || '1', 10) || 1);
    const limit = Math.min(100, Math.max(5, parseInt(sp.get('limit') || '25', 10) || 25));
    const db = await getDb();
    if (!db) return NextResponse.json({ enrollments: [], total: 0 });
    const userId = new ObjectId(auth.user.userId);
    const campaign = await campaignForUser(db, userId, id);
    if (!campaign) return NextResponse.json({ error: 'Campaign not found' }, { status: 404 });
    const query: Record<string, unknown> = { campaignId: campaign._id };
    const state = sp.get('state');
    if (state === 'active') query.state = { $in: ACTIVE_STATES };
    else if (state) query.state = state;
    const coll = db.collection(C.enrollments);
    const [total, docs] = await Promise.all([
      coll.countDocuments(query),
      coll.find(query, { projection: { lease: 0 } }).sort({ updatedAt: -1 }).skip((page - 1) * limit).limit(limit).toArray(),
    ]);
    return NextResponse.json(ser({ enrollments: docs, total, page, limit, totalPages: Math.ceil(total / limit) }));
  } catch (error) {
    console.error('list enrollments failed:', error);
    return NextResponse.json({ error: 'Failed to load enrollments' }, { status: 500 });
  }
}

/** { enrollmentId, action: 'stop' | 'send_now' } */
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAuth(request);
  if (auth.errorResponse || !auth.user) return auth.errorResponse ?? unauthorizedResponse();
  try {
    const { id } = await params;
    const body = await request.json().catch(() => ({}));
    const eid = oid(body.enrollmentId);
    if (!eid) return NextResponse.json({ error: 'Invalid enrollment' }, { status: 400 });
    const db = await getDb();
    if (!db) return NextResponse.json({ error: 'Database unavailable' }, { status: 503 });
    const userId = new ObjectId(auth.user.userId);
    const campaign = await campaignForUser(db, userId, id);
    if (!campaign) return NextResponse.json({ error: 'Campaign not found' }, { status: 404 });
    const e = await db.collection(C.enrollments).findOne({ _id: eid, campaignId: campaign._id });
    if (!e) return NextResponse.json({ error: 'Enrollment not found' }, { status: 404 });
    const now = new Date();
    if (body.action === 'stop') {
      if (!ACTIVE_STATES.includes(e.state) || e.state === 'sending') {
        return NextResponse.json({ error: `Cannot stop while ${e.state}` }, { status: 409 });
      }
      await db.collection(C.enrollments).updateOne({ _id: eid, state: e.state }, { $set: {
        state: 'stopped', active: false, stoppedReason: 'Stopped by you', nextRunAt: null, endedAt: now, updatedAt: now } });
      await db.collection('hr_user_interactions').updateOne({ userId, contactId: e.contactId },
        { $set: { activeEnrollmentId: null, prospectStatus: 'contacted', updatedAt: now } });
      await db.collection(C.drafts).updateMany({ enrollmentId: eid, status: { $in: ['pending', 'approved'] }, kind: { $ne: 'reply' } },
        { $set: { status: 'stale', updatedAt: now } });
      await db.collection(C.events).insertOne({ userId, campaignId: campaign._id, enrollmentId: eid, contactId: e.contactId,
        type: 'stopped', at: now, meta: { reason: 'manual' } });
    } else if (body.action === 'send_now') {
      if (e.state !== 'scheduled') return NextResponse.json({ error: `Enrollment is ${e.state}` }, { status: 409 });
      await db.collection(C.enrollments).updateOne({ _id: eid, state: 'scheduled' }, { $set: { nextRunAt: now, updatedAt: now } });
    } else {
      return NextResponse.json({ error: 'Unknown action' }, { status: 400 });
    }
    return NextResponse.json(ser({ enrollment: await db.collection(C.enrollments).findOne({ _id: eid }, { projection: { lease: 0 } }) }));
  } catch (error) {
    console.error('update enrollment failed:', error);
    return NextResponse.json({ error: 'Failed to update enrollment' }, { status: 500 });
  }
}
