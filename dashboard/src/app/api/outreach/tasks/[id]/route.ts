import { NextResponse } from 'next/server';
import { ObjectId } from 'mongodb';
import { requireAuth, unauthorizedResponse } from '@/app/lib/auth';
import { getDb } from '@/app/lib/db';
import { C, oid } from '@/app/lib/outreach';

export const dynamic = 'force-dynamic';

/** { status: 'done' | 'skipped' } for a LinkedIn task (the user sends the note on LinkedIn themselves). */
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAuth(request);
  if (auth.errorResponse || !auth.user) return auth.errorResponse ?? unauthorizedResponse();
  try {
    const { id } = await params;
    const _id = oid(id);
    const body = await request.json().catch(() => ({}));
    if (!_id || !['done', 'skipped'].includes(body.status)) return NextResponse.json({ error: 'Invalid request' }, { status: 400 });
    const db = await getDb();
    if (!db) return NextResponse.json({ error: 'Database unavailable' }, { status: 503 });
    const userId = new ObjectId(auth.user.userId);
    const task = await db.collection(C.tasks).findOneAndUpdate({ _id, userId, status: 'open' },
      { $set: { status: body.status, doneAt: new Date() } });
    if (!task) return NextResponse.json({ error: 'Task not found or already closed' }, { status: 404 });
    await db.collection(C.events).insertOne({ userId, campaignId: task.campaignId, enrollmentId: task.enrollmentId,
      contactId: task.contactId, type: body.status === 'done' ? 'task_done' : 'task_skipped', at: new Date() });
    if (body.status === 'done') {
      await db.collection('hr_user_interactions').updateOne({ userId, contactId: task.contactId },
        { $set: { messageSent: true, lastLinkedinMessageSentDate: new Date().toISOString().slice(0, 10) } });
    }
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error('update task failed:', error);
    return NextResponse.json({ error: 'Failed to update task' }, { status: 500 });
  }
}
