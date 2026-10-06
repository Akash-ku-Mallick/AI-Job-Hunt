import { requireAuth, unauthorizedResponse } from '@/app/lib/auth';
import { NextResponse } from 'next/server';
import { ObjectId } from 'mongodb';
import { getDb } from '@/app/lib/db';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { EMAIL_RE, serializeQueueItem, spawnDetached } from '@/app/lib/automation';
import { runPythonJson } from '@/app/lib/python';

const ACTIONS = ['send', 'skip', 'set_email', 'edit_draft', 'rewrite', 'research'] as const;
const REWRITE_STATUSES = ['pending_email', 'pending_approval'];
const RECENT_DRAFTS = 10;
const SEARCH_TIMEOUT_MS = 30 * 60 * 1000; // matches FINDER_TASK_TIMEOUT in automation/runner.py

interface WriteResult {
  success: boolean;
  subject?: string;
  body?: string;
  archetype?: string;
  source?: 'ai' | 'repaired' | 'template';
  error?: string;
}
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
      return NextResponse.json({ error: 'action must be send, skip, set_email, edit_draft, rewrite or research' }, { status: 400 });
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
        // Keep source / archetype: an edited AI draft is still an AI-written one
        $set =
          item.draft && typeof item.draft === 'object'
            ? { ...$set, 'draft.subject': subject, 'draft.body': draftBody }
            : { ...$set, draft: { subject, body: draftBody } };
        break;
      }
      case 'research': {
        // "Search again": a Python process starts a fresh hr_finder search (24 h dedupe bypassed) and records the
        // new task on the item; the worker's resolve step (or "Check recruiter results") applies it later.
        if (item.status !== 'pending_email') {
          return NextResponse.json({ error: `Cannot search again for an item with status "${item.status}"` }, { status: 409 });
        }
        const searching = item.finderTaskId && !item.finderTaskDone;
        const last = item.updatedAt instanceof Date ? item.updatedAt.getTime() : 0;
        if (searching && Date.now() - last < SEARCH_TIMEOUT_MS) {
          return NextResponse.json({ error: 'A recruiter search is still running for this job' }, { status: 409 });
        }
        try {
          await spawnDetached(['automation_worker.py', '--research-item', id, '--user-id', userId.toString()]);
        } catch (err) {
          console.error('Error starting the recruiter search:', err);
          return NextResponse.json({ error: 'Could not start the recruiter search' }, { status: 500 });
        }
        return NextResponse.json({ success: true, item: serializeQueueItem(item) });
      }
      case 'rewrite': {
        if (!REWRITE_STATUSES.includes(item.status)) {
          return NextResponse.json({ error: `Cannot rewrite the draft of an item with status "${item.status}"` }, { status: 409 });
        }
        const job = await db.collection('jobs').findOne(
          { userId, $or: [{ ReferenceURL: item.jobRef }, { url: item.jobRef }] },
          { projection: { Description: 1, description: 1, companyDetail: 1 } }
        );
        const recent = await coll
          .find({ userId, _id: { $ne: _id }, 'draft.body': { $exists: true } }, { projection: { 'draft.body': 1 } })
          .sort({ createdAt: -1 })
          .limit(RECENT_DRAFTS)
          .toArray();
        const payload = {
          title: String(item.title || ''),
          company: String(item.company || ''),
          description: String(job?.Description || job?.description || '').slice(0, 8000),
          research: String(job?.companyDetail || '').slice(0, 2000),
          recruiter: item.contactName || item.contactTitle
            ? { name: String(item.contactName || ''), title: String(item.contactTitle || '') }
            : null,
          recentDrafts: recent.map((r) => String(r.draft?.body || '')).filter(Boolean),
          currentDraft: String(item.draft?.body || '').slice(0, 6000),
        };
        const jobFile = path.join(os.tmpdir(), `outreach_job_${Date.now()}_${Math.random().toString(36).slice(2)}.json`);
        let written: WriteResult;
        try {
          fs.writeFileSync(jobFile, JSON.stringify(payload), 'utf8');
          written = await runPythonJson<WriteResult>(
            ['outreach_writer.py', '--kind', 'email', '--user-id', userId.toString(), '--job-file', jobFile],
            120_000
          );
        } catch (err) {
          console.error('Error rewriting the draft:', err);
          return NextResponse.json({ error: (err instanceof Error && err.message) || 'Could not rewrite the draft.' }, { status: 500 });
        } finally {
          try { fs.unlinkSync(jobFile); } catch {}
        }
        if (!written.success || !written.body) {
          return NextResponse.json({ error: written.error || 'Could not rewrite the draft.' }, { status: 500 });
        }
        filter = { ...filter, status: item.status };
        $set = {
          ...$set,
          draft: {
            subject: written.subject || item.draft?.subject || '',
            body: written.body,
            source: written.source || 'template',
            archetype: written.archetype || null,
          },
        };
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
