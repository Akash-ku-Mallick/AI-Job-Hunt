import { requireAuth, unauthorizedResponse } from '@/app/lib/auth';
import { NextResponse } from 'next/server';
import { ObjectId } from 'mongodb';
import { getDb } from '@/app/lib/db';
import { QUEUE_STATUSES, serializeQueueItem } from '@/app/lib/automation';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const authCheck = await requireAuth(request);
  if (authCheck.errorResponse || !authCheck.user) return authCheck.errorResponse ?? unauthorizedResponse();

  try {
    const { searchParams } = new URL(request.url);
    const status = searchParams.get('status');
    const page = Math.max(1, parseInt(searchParams.get('page') || '1', 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(searchParams.get('limit') || '20', 10) || 20));

    if (status && !(QUEUE_STATUSES as readonly string[]).includes(status)) {
      return NextResponse.json({ error: 'Invalid status' }, { status: 400 });
    }

    const db = await getDb();
    if (!db) return NextResponse.json({ items: [], total: 0, page, limit, totalPages: 0 });

    const userId = new ObjectId(authCheck.user.userId);
    const query: Record<string, unknown> = { userId };
    query.status = status ? status : { $nin: ['sent', 'skipped'] };

    const coll = db.collection('automation_queue');
    const [docs, total] = await Promise.all([
      coll.find(query).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).toArray(),
      coll.countDocuments(query),
    ]);

    return NextResponse.json({
      items: docs.map(serializeQueueItem),
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    });
  } catch (error) {
    console.error('Error reading automation queue:', error);
    return NextResponse.json({ error: 'Failed to read automation queue' }, { status: 500 });
  }
}
