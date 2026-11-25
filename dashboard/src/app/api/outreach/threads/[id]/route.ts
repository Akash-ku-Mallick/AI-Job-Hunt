import { NextResponse } from 'next/server';
import { ObjectId } from 'mongodb';
import { requireAuth, unauthorizedResponse } from '@/app/lib/auth';
import { getDb } from '@/app/lib/db';
import { C, oid, ser } from '@/app/lib/outreach';

export const dynamic = 'force-dynamic';

/** One conversation: every message (both directions), open drafts, the enrollment and its campaign. */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAuth(request);
  if (auth.errorResponse || !auth.user) return auth.errorResponse ?? unauthorizedResponse();
  try {
    const { id } = await params;
    const _id = oid(id);
    if (!_id) return NextResponse.json({ error: 'Invalid id' }, { status: 400 });
    const db = await getDb();
    if (!db) return NextResponse.json({ error: 'Database unavailable' }, { status: 503 });
    const userId = new ObjectId(auth.user.userId);
    const thread = await db.collection(C.threads).findOne({ _id, userId });
    if (!thread) return NextResponse.json({ error: 'Thread not found' }, { status: 404 });
    const [messages, drafts, enrollment, campaign] = await Promise.all([
      db.collection(C.messages).find({ threadId: _id, status: { $in: ['sent', 'received', 'bounced'] } },
        { projection: { references: 0, idempotencyKey: 0 } }).sort({ at: 1, createdAt: 1 }).toArray(),
      db.collection(C.drafts).find({ enrollmentId: thread.enrollmentId, status: { $in: ['pending', 'approved'] } })
        .sort({ createdAt: -1 }).toArray(),
      db.collection(C.enrollments).findOne({ _id: thread.enrollmentId }, { projection: { lease: 0 } }),
      db.collection(C.campaigns).findOne({ _id: thread.campaignId }, { projection: { name: 1, steps: 1, status: 1 } }),
    ]);
    return NextResponse.json(ser({ thread: { ...thread, references: undefined }, messages, drafts, enrollment, campaign }));
  } catch (error) {
    console.error('get thread failed:', error);
    return NextResponse.json({ error: 'Failed to load thread' }, { status: 500 });
  }
}

/** { read: true } clears the unread badge · { status: 'closed' | 'open' } */
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAuth(request);
  if (auth.errorResponse || !auth.user) return auth.errorResponse ?? unauthorizedResponse();
  try {
    const { id } = await params;
    const _id = oid(id);
    if (!_id) return NextResponse.json({ error: 'Invalid id' }, { status: 400 });
    const body = await request.json().catch(() => ({}));
    const set: Record<string, unknown> = {};
    if (body.read) set.unread = 0;
    if (['closed', 'open', 'needs_reply'].includes(body.status)) set.status = body.status;
    if (!Object.keys(set).length) return NextResponse.json({ error: 'Nothing to change' }, { status: 400 });
    const db = await getDb();
    if (!db) return NextResponse.json({ error: 'Database unavailable' }, { status: 503 });
    const res = await db.collection(C.threads).updateOne({ _id, userId: new ObjectId(auth.user.userId) }, { $set: set });
    if (!res.matchedCount) return NextResponse.json({ error: 'Thread not found' }, { status: 404 });
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error('update thread failed:', error);
    return NextResponse.json({ error: 'Failed to update thread' }, { status: 500 });
  }
}
