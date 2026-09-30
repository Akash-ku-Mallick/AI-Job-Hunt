import { requireAuth, unauthorizedResponse } from '@/app/lib/auth';
import { NextResponse } from 'next/server';
import { ObjectId } from 'mongodb';
import { getDb } from '@/app/lib/db';
import { EMAIL_RE, serializeQueueItem } from '@/app/lib/automation';

const ACTIONS = ['send', 'skip', 'set_email', 'edit_draft'] as const;
const OPEN_STATUSES = ['pending_email', 'pending_approval', 'failed'];

/**
 * Change a queue item. The dashboard never sends email itself: "send" only marks the item
 * "approved" and the Python worker delivers it within ~15 s.
 */
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const authCheck = await requireAuth(request);
  if (authCheck.errorResponse || !authCheck.user) return authCheck.errorResponse ?? unauthorizedResponse();

  try {
    const { id } = await params;
    if (!ObjectId.isValid(id)) return NextResponse.json({ error: 'Invalid id' }, { status: 400 });

    const body = await request.json().catch(() => null);
    const action = body?.action;
    if (!(ACTIONS as readonly string[]).includes(action)) {
      return NextResponse.json({ error: 'action must be send, skip, set_email or edit_draft' }, { status: 400 });
    }

    const db = await getDb();
    if (!db) return NextResponse.json({ error: 'Database not connected' }, { status: 503 });

    const userId = new ObjectId(authCheck.user.userId);
    const _id = new ObjectId(id);
    const coll = db.collection('automation_queue');
    const item = await coll.findOne({ _id, userId });
    if (!item) return NextResponse.json({ error: 'Queue item not found' }, { status: 404 });

    const now = new Date();
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    if (email && !EMAIL_RE.test(email)) {
      return NextResponse.json({ error: 'Invalid email address' }, { status: 400 });
    }

    let filter: Record<string, unknown> = { _id, userId };
    let $set: Record<string, unknown> = { updatedAt: now };

    switch (action) {
      case 'send': {
        if (item.status === 'pending_approval') {
          filter = { ...filter, status: 'pending_approval' };
          $set = { ...$set, status: 'approved', error: null };
          if (email) Object.assign($set, { contactEmail: email, emailVerified: false });
        } else if (item.status === 'pending_email' && email) {
          filter = { ...filter, status: 'pending_email' };
          $set = { ...$set, status: 'approved', contactEmail: email, emailVerified: false, error: null };
        } else if (item.status === 'pending_email') {
          return NextResponse.json({ error: 'This job has no recruiter email yet - provide one first' }, { status: 409 });
        } else {
          return NextResponse.json({ error: `Cannot send an item with status "${item.status}"` }, { status: 409 });
        }
        break;
      }
      case 'skip': {
        if (!OPEN_STATUSES.includes(item.status) && item.status !== 'approved') {
          return NextResponse.json({ error: `Cannot skip an item with status "${item.status}"` }, { status: 409 });
        }
        filter = { ...filter, status: item.status };
        $set = { ...$set, status: 'skipped' };
        break;
      }
      case 'set_email': {
        if (!email) return NextResponse.json({ error: 'A valid email is required' }, { status: 400 });
        if (!OPEN_STATUSES.includes(item.status)) {
          return NextResponse.json({ error: `Cannot change the email of an item with status "${item.status}"` }, { status: 409 });
        }
        filter = { ...filter, status: item.status };
        $set = { ...$set, contactEmail: email, emailVerified: false, status: 'pending_approval', error: null };
        break;
      }
      case 'edit_draft': {
        const subject = typeof body.subject === 'string' ? body.subject.trim() : '';
        const draftBody = typeof body.body === 'string' ? body.body.trim() : '';
        if (!subject || !draftBody) {
          return NextResponse.json({ error: 'subject and body are required' }, { status: 400 });
        }
        if (subject.length > 300 || draftBody.length > 20000) {
          return NextResponse.json({ error: 'Draft is too long' }, { status: 400 });
        }
        if (!OPEN_STATUSES.includes(item.status)) {
          return NextResponse.json({ error: `Cannot edit the draft of an item with status "${item.status}"` }, { status: 409 });
        }
        filter = { ...filter, status: item.status };
        $set = { ...$set, draft: { subject, body: draftBody } };
        break;
      }
    }

    const updated = await coll.findOneAndUpdate(filter, { $set }, { returnDocument: 'after' });
    if (!updated) {
      return NextResponse.json({ error: 'The item changed in the meantime - refresh and try again' }, { status: 409 });
    }
    return NextResponse.json({ success: true, item: serializeQueueItem(updated) });
  } catch (error) {
    console.error('Error updating automation queue item:', error);
    return NextResponse.json({ error: 'Failed to update queue item' }, { status: 500 });
  }
}
