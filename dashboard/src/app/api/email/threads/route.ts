import { NextResponse } from 'next/server';
import { ObjectId } from 'mongodb';
import { requireAuth, unauthorizedResponse } from '@/app/lib/auth';
import { getDb } from '@/app/lib/db';
import { runPythonJson } from '@/app/lib/python';

export const dynamic = 'force-dynamic';

function serializeThread(doc: any) {
  return {
    ...doc,
    _id: String(doc._id),
    userId: doc.userId ? String(doc.userId) : undefined,
    jobId: doc.jobId ? String(doc.jobId) : undefined,
    contactId: doc.contactId ? String(doc.contactId) : undefined,
  };
}

export async function GET(request: Request) {
  const auth = await requireAuth(request);
  if (auth.errorResponse || !auth.user) return auth.errorResponse ?? unauthorizedResponse();

  try {
    const { searchParams } = new URL(request.url);
    const status = (searchParams.get('status') || '').trim().toLowerCase();
    const jobRef = (searchParams.get('jobRef') || '').trim();
    const messageId = (searchParams.get('messageId') || '').trim().toLowerCase();
    const page = Math.max(1, parseInt(searchParams.get('page') || '1', 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(searchParams.get('limit') || '25', 10) || 25));

    const db = await getDb();
    if (!db) {
      return NextResponse.json({ success: true, threads: [], total: 0 });
    }

    const query: Record<string, unknown> = {
      userId: new ObjectId(auth.user.userId),
    };
    if (status && status !== 'all') {
      if (status === 'failed') {
        query.status = { $in: ['bounced', 'silent_failed'] };
      } else if (status === 'succeeded') {
        query.status = { $in: ['replied', 'interview', 'offer'] };
      } else {
        query.status = status;
      }
    }
    if (jobRef) query.jobRef = jobRef;
    if (messageId) query.messageIds = messageId;

    const [total, docs] = await Promise.all([
      db.collection('email_threads').countDocuments(query),
      db.collection('email_threads')
        .find(query)
        .sort({ updatedAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .toArray(),
    ]);

    return NextResponse.json({
      success: true,
      total,
      page,
      limit,
      silentFailureDays: parseInt(process.env.EMAIL_SILENT_FAILURE_DAYS || '3', 10) || 3,
      threads: docs.map(serializeThread),
    });
  } catch (error: any) {
    console.error('Error listing email_threads:', error);
    return NextResponse.json({ error: error?.message || 'Failed to fetch email threads' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const auth = await requireAuth(request);
  if (auth.errorResponse || !auth.user) return auth.errorResponse ?? unauthorizedResponse();

  try {
    const body = await request.json().catch(() => ({}));
    const action = body?.action || 'sync';

    if (action === 'sync') {
      const lookbackDays = Number(body?.lookbackDays);
      const args = ['email_watcher.py', '--poll', '--json'];
      if (Number.isFinite(lookbackDays) && lookbackDays > 0 && lookbackDays <= 365) {
        args.push('--lookback-days', String(Math.floor(lookbackDays)));
      }
      const res = await runPythonJson(args, 120_000);
      return NextResponse.json(res);
    }

    if (action === 'analyze') {
      const threadId = String(body?.threadId || '').trim();
      if (!threadId || !ObjectId.isValid(threadId)) {
        return NextResponse.json({ error: 'Valid threadId is required' }, { status: 400 });
      }
      const db = await getDb();
      if (!db) return NextResponse.json({ error: 'Database unavailable' }, { status: 503 });
      const owned = await db.collection('email_threads').findOne({
        _id: new ObjectId(threadId),
        userId: new ObjectId(auth.user.userId),
      });
      if (!owned) {
        return NextResponse.json({ error: 'Thread not found' }, { status: 404 });
      }
      const res = await runPythonJson(['email_tracker.py', '--analyze-thread', threadId], 60_000);
      return NextResponse.json(res);
    }

    if (action === 'sweep_silent') {
      const res = await runPythonJson(
        ['email_tracker.py', '--sweep-silent', '--user-id', auth.user.userId],
        60_000
      );
      return NextResponse.json(res);
    }

    return NextResponse.json({ error: 'Invalid action' }, { status: 400 });
  } catch (error: any) {
    console.error('Error in /api/email/threads POST:', error);
    return NextResponse.json({ error: error?.message || 'Thread action failed' }, { status: 500 });
  }
}
