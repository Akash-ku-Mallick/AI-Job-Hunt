import { requireAuth } from '@/app/lib/auth';
import { NextResponse } from 'next/server';
import { getDb } from '@/app/lib/db';
import { ObjectId } from 'mongodb';

export async function GET(request: Request) {
  const authCheck = await requireAuth(request);
  if (authCheck.errorResponse) return authCheck.errorResponse;

  try {
    const db = await getDb();
    if (!db) {
      return NextResponse.json({ success: true, count: 0, referrals: [] });
    }

    const query: any = {};
    if (authCheck.user?.userId) {
      query.userId = new ObjectId(authCheck.user.userId);
    }

    const mongoRecords = await db.collection('referrals').find(query).sort({ updatedAt: -1, createdAt: -1 }).toArray();
    const records = mongoRecords.map((r: any) => ({ ...r, _id: String(r._id) }));

    return NextResponse.json({
      success: true,
      count: records.length,
      referrals: records,
    });
  } catch (error: any) {
    console.error('Error fetching referral history:', error);
    return NextResponse.json({ error: error.message || 'Failed to fetch referral history.' }, { status: 500 });
  }
}
