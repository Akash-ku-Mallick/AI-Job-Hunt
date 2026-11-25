import { requireAuth } from '@/app/lib/auth';
import { NextResponse } from 'next/server';
import { getDb } from '@/app/lib/db';
import { attachThreadsToActivities } from '@/app/lib/emailThreads';
import { ObjectId } from 'mongodb';

export async function GET(request: Request) {
  const authCheck = await requireAuth(request);
  if (authCheck.errorResponse) return authCheck.errorResponse;

  try {
    const { searchParams } = new URL(request.url);
    const q = searchParams.get('q');

    if (!q || !q.trim()) {
      return NextResponse.json({ activities: [], total: 0 });
    }

    const db = await getDb();
    if (!db) {
      return NextResponse.json({ activities: [], total: 0 });
    }

    const term = q.trim();
    const regex = { $regex: term, $options: 'i' };

    const query: any = {
      $or: [
        { title: regex },
        { description: regex },
        { 'metadata.company': regex },
        { 'metadata.recipientEmail': regex },
        { 'metadata.jobTitle': regex },
        { 'metadata.subject': regex },
        { tags: regex }
      ]
    };
    if (authCheck.user?.userId) {
      query.userId = new ObjectId(authCheck.user.userId);
    }

    const rawActivities = await db.collection('activity_logs')
      .find(query)
      .sort({ timestamp: -1 })
      .limit(300)
      .toArray();

    const userObjId = authCheck.user?.userId && ObjectId.isValid(authCheck.user.userId) ? new ObjectId(authCheck.user.userId) : undefined;
    const activities = await attachThreadsToActivities(db, userObjId, rawActivities);

    return NextResponse.json({ activities, total: activities.length });
  } catch (error: any) {
    console.error("Error in activity search API:", error);
    return NextResponse.json({ error: error.message || "Failed to search activities" }, { status: 500 });
  }
}
