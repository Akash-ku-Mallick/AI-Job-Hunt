import { NextResponse } from 'next/server';
import { ObjectId } from 'mongodb';
import { getDb } from '@/app/lib/db';
import { getAuthUser, requireAuth } from '@/app/lib/auth';
import { attachThreadsToActivities } from '@/app/lib/emailThreads';

export async function GET(request: Request) {
  const authCheck = await requireAuth(request);
  if (authCheck.errorResponse) return authCheck.errorResponse;

  try {
    const authUser = await getAuthUser(request);
    const { searchParams } = new URL(request.url);
    const month = searchParams.get('month'); // e.g. "2026-08"
    const date = searchParams.get('date');   // e.g. "2026-08-10"

    const db = await getDb();
    if (!db) {
      return NextResponse.json({ activities: [], activitiesByDate: {} });
    }

    // Some activities (e.g. those logged by the background email watcher) may
    // predate per-user isolation and have no userId set. Include those
    // legacy/global records alongside the current user's own activities so
    // they are not silently hidden from the calendar/stats.
    const andClauses: Record<string, unknown>[] = [];
    if (authUser) {
      andClauses.push({ userId: new ObjectId(authUser.userId) });
    }
    if (date) {
      andClauses.push({ date_str: date });
    } else if (month) {
      andClauses.push({ date_str: { $regex: `^${month}` } });
    }
    const query: any = andClauses.length > 0 ? { $and: andClauses } : {};

    const rawActivities = await db.collection('activity_logs')
      .find(query)
      .sort({ timestamp: -1 })
      .limit(500)
      .toArray();

    const userObjId = authUser?.userId && ObjectId.isValid(authUser.userId) ? new ObjectId(authUser.userId) : undefined;
    const activities = await attachThreadsToActivities(db, userObjId, rawActivities);

    // Group activities by date_str
    const activitiesByDate: Record<string, any[]> = {};
    for (const act of activities) {
      const d = act.date_str || new Date(act.timestamp).toISOString().split('T')[0];
      if (!activitiesByDate[d]) {
        activitiesByDate[d] = [];
      }
      activitiesByDate[d].push(act);
    }

    // Fallback: scraper runs don't always emit a JOB_SCRAPED activity_logs
    // entry, so when the requested month has none, derive a "jobs scraped"
    // count directly from the jobs collection's created_at timestamps.
    let jobsScrapedFallbackCount = 0;
    if (month) {
      const hasJobScrapedActivity = activities.some((a) => a.type === 'JOB_SCRAPED');
      if (!hasJobScrapedActivity) {
        const [yStr, mStr] = month.split('-');
        const y = parseInt(yStr, 10);
        const m = parseInt(mStr, 10); // 1-indexed
        const monthStart = new Date(Date.UTC(y, m - 1, 1));
        const monthEnd = new Date(Date.UTC(y, m, 1));
        const jobsQuery: Record<string, unknown> = {
          created_at: { $gte: monthStart, $lt: monthEnd }
        };
        if (authUser) {
          jobsQuery.userId = new ObjectId(authUser.userId);
        }
        try {
          jobsScrapedFallbackCount = await db.collection('jobs').countDocuments(jobsQuery);
        } catch {
          jobsScrapedFallbackCount = 0;
        }
      }
    }

    return NextResponse.json({ activities, activitiesByDate, total: activities.length, jobsScrapedFallbackCount });
  } catch (error: any) {
    console.error("Error fetching activity logs:", error);
    return NextResponse.json({ error: error.message || "Failed to fetch activity logs" }, { status: 500 });
  }
}
