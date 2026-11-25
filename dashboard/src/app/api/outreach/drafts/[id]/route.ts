import { NextResponse } from 'next/server';
import { ObjectId } from 'mongodb';
import { requireAuth, unauthorizedResponse } from '@/app/lib/auth';
import { getDb } from '@/app/lib/db';
import { runPythonJson } from '@/app/lib/python';
import { C, oid, ser } from '@/app/lib/outreach';

export const dynamic = 'force-dynamic';

/**
 * { subject?, body?, action: 'save' | 'approve' }. Approving a step draft releases its enrollment: the scheduler
 * sends it at the next free slot (within the window, caps and spacing). Edits are kept even if the AI rewrites.
 */
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAuth(request);
  if (auth.errorResponse || !auth.user) return auth.errorResponse ?? unauthorizedResponse();
  try {
    const { id } = await params;
    const _id = oid(id);
    if (!_id) return NextResponse.json({ error: 'Invalid id' }, { status: 400 });
    const body = await request.json().catch(() => ({}));
    const db = await getDb();
    if (!db) return NextResponse.json({ error: 'Database unavailable' }, { status: 503 });
    const userId = new ObjectId(auth.user.userId);
    const draft = await db.collection(C.drafts).findOne({ _id, userId });
    if (!draft) return NextResponse.json({ error: 'Draft not found' }, { status: 404 });
    if (!['pending', 'approved'].includes(draft.status)) {
      return NextResponse.json({ error: `Draft is ${draft.status}` }, { status: 409 });
    }
    const now = new Date();
    const set: Record<string, unknown> = { updatedAt: now };
    if (typeof body.body === 'string') {
      if (!body.body.trim()) return NextResponse.json({ error: 'The email body is empty' }, { status: 400 });
      set.body = body.body.slice(0, 10000);
      set.editedByUser = true;
    }
    if (typeof body.subject === 'string' && draft.kind === 'email') set.subject = body.subject.slice(0, 200);
    if (body.action === 'approve') {
      if (draft.kind === 'reply') return NextResponse.json({ error: 'Send replies with POST' }, { status: 400 });
      set.status = 'approved';
      set.approvedAt = now;
    } else if (body.action !== 'save') {
      return NextResponse.json({ error: 'Unknown action' }, { status: 400 });
    }
    await db.collection(C.drafts).updateOne({ _id, status: draft.status }, { $set: set });
    if (body.action === 'approve') {
      await db.collection(C.enrollments).updateOne(
        { _id: draft.enrollmentId, state: 'awaiting_approval' },
        { $set: { state: 'scheduled', nextRunAt: now, updatedAt: now }, $unset: { pendingDraftId: '' } });
    }
    return NextResponse.json(ser({ draft: await db.collection(C.drafts).findOne({ _id }) }));
  } catch (error) {
    console.error('update draft failed:', error);
    return NextResponse.json({ error: 'Failed to update draft' }, { status: 500 });
  }
}

/** Sends a reply draft now, threaded on the prospect's message (campaigns.engine.send_reply). */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAuth(request);
  if (auth.errorResponse || !auth.user) return auth.errorResponse ?? unauthorizedResponse();
  try {
    const { id } = await params;
    const _id = oid(id);
    if (!_id) return NextResponse.json({ error: 'Invalid id' }, { status: 400 });
    const body = await request.json().catch(() => ({}));
    const db = await getDb();
    if (!db) return NextResponse.json({ error: 'Database unavailable' }, { status: 503 });
    const userId = new ObjectId(auth.user.userId);
    const draft = await db.collection(C.drafts).findOne({ _id, userId, kind: 'reply' });
    if (!draft) return NextResponse.json({ error: 'Reply draft not found' }, { status: 404 });
    if (typeof body.body === 'string' && body.body.trim()) {
      await db.collection(C.drafts).updateOne({ _id }, { $set: { body: body.body.slice(0, 10000), editedByUser: true, updatedAt: new Date() } });
    }
    const res = await runPythonJson<{ success: boolean; error?: string; messageId?: string }>(
      ['-m', 'campaigns.cli', 'send-reply', '--user-id', auth.user.userId, '--draft-id', id], 120_000);
    if (!res.success) return NextResponse.json({ error: res.error || 'Send failed' }, { status: 502 });
    return NextResponse.json({ ok: true, messageId: res.messageId });
  } catch (error: any) {
    console.error('send reply failed:', error);
    return NextResponse.json({ error: error?.message || 'Send failed' }, { status: 500 });
  }
}
