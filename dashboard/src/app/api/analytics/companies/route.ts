import { NextResponse } from 'next/server';
import { getDb } from '@/app/lib/db';
import { ObjectId } from 'mongodb';
import { requireAuth } from '@/app/lib/auth';
import { resolveDateRange } from '@/lib/analytics/dateRanges';
import { getCompanyAnalytics } from '@/lib/analytics/aggregations';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const { user: authUser, errorResponse: authError } = await requireAuth(request);
    if (authError || !authUser) {
      return authError || NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const db = await getDb();
    if (!db) {
      return NextResponse.json({ error: 'Database connection failed' }, { status: 500 });
    }

    const { searchParams } = new URL(request.url);
    const rangePreset = searchParams.get('range') || 'all';
    const customStart = searchParams.get('startDate');
    const customEnd = searchParams.get('endDate');
    const minJobs = parseInt(searchParams.get('minJobs') || '1', 10) || 1;

    const dateRange = resolveDateRange(rangePreset, customStart, customEnd);
    const userId = new ObjectId(authUser.userId);

    const data = await getCompanyAnalytics(db, userId, dateRange, minJobs);

    return NextResponse.json({ success: true, data });
  } catch (error: any) {
    console.error('Error in /api/analytics/companies:', error);
    return NextResponse.json(
      { success: false, error: error.message || 'Failed to fetch company analytics' },
      { status: 500 }
    );
  }
}
