import { requireAuth, unauthorizedResponse } from '@/app/lib/auth';
import { getDb } from '@/app/lib/db';
import { NextResponse } from 'next/server';
import { ObjectId } from 'mongodb';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const authCheck = await requireAuth(request);
  if (authCheck.errorResponse || !authCheck.user) return authCheck.errorResponse ?? unauthorizedResponse();

  const id = new URL(request.url).searchParams.get('id')?.trim();
  if (!id) return NextResponse.json({ error: 'id is required.' }, { status: 400 });

  const userIdStr = authCheck.user.userId;
  if (!ObjectId.isValid(userIdStr)) return unauthorizedResponse();

  try {
    const db = await getDb();
    if (!db) return NextResponse.json({ error: 'Database unavailable.' }, { status: 503 });

    // Task ids and userId may be stored as ObjectId or string.
    const ids: unknown[] = ObjectId.isValid(id) ? [new ObjectId(id), id] : [id];
    const userIds: unknown[] = [new ObjectId(userIdStr), userIdStr];
    const task = await db
      .collection('hr_finder_tasks')
      .findOne({ _id: { $in: ids }, userId: { $in: userIds } } as never);
    if (!task) return NextResponse.json({ error: 'Task not found.' }, { status: 404 });

    return NextResponse.json({
      state: task.state ?? 'queued',
      what: task.what ?? [],
      result: task.result ?? null,
      error: task.error ?? null,
      updatedAt: task.updatedAt ?? null,
    });
  } catch (error) {
    console.error('[hr-finder/task] failed:', error);
    return NextResponse.json({ error: 'Failed to read task.' }, { status: 500 });
  }
}
