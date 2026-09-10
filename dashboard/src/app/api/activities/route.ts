import { NextResponse } from 'next/server';
import { ObjectId } from 'mongodb';
import { getDb } from '@/app/lib/db';
import { getAuthUser } from '@/app/lib/auth';

export async function GET(request: Request) {
  try {
    const authUser = await getAuthUser(request);
    const { searchParams } = new URL(request.url);
    const month = searchParams.get('month'); // e.g. "2026-08"
    const date = searchParams.get('date');   // e.g. "2026-08-10"

    const db = await getDb();
    if (!db) {
      return NextResponse.json({ activities: [], activitiesByDate: {} });
    }

    const query: any = {};
    if (authUser) {
      query.userId = new ObjectId(authUser.userId);
    }
    if (date) {
      query.date_str = date;
    } else if (month) {
      query.date_str = { $regex: `^${month}` };
    }

    const activities = await db.collection('activity_logs')
      .find(query)
      .sort({ timestamp: -1 })
      .limit(500)
      .toArray();

    // Group activities by date_str
    const activitiesByDate: Record<string, any[]> = {};
    for (const act of activities) {
      const d = act.date_str || new Date(act.timestamp).toISOString().split('T')[0];
      if (!activitiesByDate[d]) {
        activitiesByDate[d] = [];
      }
      activitiesByDate[d].push(act);
    }

    return NextResponse.json({ activities, activitiesByDate, total: activities.length });
  } catch (error: any) {
    console.error("Error fetching activity logs:", error);
    return NextResponse.json({ error: error.message || "Failed to fetch activity logs" }, { status: 500 });
  }
}
