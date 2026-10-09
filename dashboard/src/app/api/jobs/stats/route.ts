import { NextResponse } from 'next/server';
import { getDb } from '@/app/lib/db';
import { ObjectId } from 'mongodb';
import { requireAuth } from '@/app/lib/auth';

export async function GET(request: Request) {
  try {
    // Job data is per user: without a valid session return 401 (the client refreshes and retries)
    const { user: authUser, errorResponse: authError } = await requireAuth(request);
    if (authError) return authError;
    const db = await getDb();

    if (!db) {
      return NextResponse.json({ error: 'Database not connected' }, { status: 503 });
    }

    const userFilter: any = {};
    if (authUser?.userId && ObjectId.isValid(authUser.userId)) {
      userFilter.userId = new ObjectId(authUser.userId);
    }

    const activeQuery = {
      isDeleted: { $ne: true },
      ...userFilter,
    };

    const autoAppliedQuery = {
      ...activeQuery,
      $or: [
        { autoApplied: true },
        { Status: { $regex: 'AUTO-APPLIED', $options: 'i' } }
      ]
    };

    const outreachSentQuery = {
      ...activeQuery,
      $or: [
        { Status: { $regex: 'OUTREACH SENT', $options: 'i' } },
        { sent_emails: { $exists: true, $not: { $size: 0 } } }
      ]
    };

    const archivedQuery = {
      isDeleted: true,
      ...userFilter,
    };

    const offersQuery = {
      'classification.intent': 'OFFER',
      ...userFilter,
    };

    // Run parallel high-speed countDocuments
    const [
      totalJobs,
      autoAppliedJobs,
      outreachSentJobs,
      archivedCount,
      offersCount
    ] = await Promise.all([
      db.collection('jobs').countDocuments(activeQuery),
      db.collection('jobs').countDocuments(autoAppliedQuery),
      db.collection('jobs').countDocuments(outreachSentQuery),
      db.collection('jobs').countDocuments(archivedQuery),
      db.collection('received_emails').countDocuments(offersQuery)
    ]);

    const filteredReadyJobs = Math.max(0, totalJobs - autoAppliedJobs - outreachSentJobs);

    return NextResponse.json({
      success: true,
      stats: {
        offersCount,
        totalJobs,
        autoAppliedJobs,
        outreachSentJobs,
        filteredReadyJobs,
        archivedCount,
      },
      source: 'mongodb'
    });
  } catch (error: any) {
    console.error('Error fetching job stats:', error);
    return NextResponse.json(
      { error: error.message || 'Failed to fetch job statistics' },
      { status: 500 }
    );
  }
}
