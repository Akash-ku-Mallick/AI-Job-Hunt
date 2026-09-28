import { requireAuth } from '@/app/lib/auth';
import { NextResponse } from 'next/server';
import { getDb } from '@/app/lib/db';

export async function POST(request: Request) {
  const authCheck = await requireAuth(request);
  if (authCheck.errorResponse) return authCheck.errorResponse;

  try {
    const db = await getDb();
    if (!db) {
      return NextResponse.json(
        { error: 'Could not connect to MongoDB database.' },
        { status: 500 }
      );
    }

    const body = await request.json();
    const { portal_ids, user_status, email_used } = body;

    if (!Array.isArray(portal_ids) || portal_ids.length === 0 || !user_status) {
      return NextResponse.json(
        { error: 'Invalid payload: portal_ids array and user_status required.' },
        { status: 400 }
      );
    }

    const integrationsColl = db.collection('user_integrations');
    const now = new Date();

    const bulkOps = portal_ids.map((id: string) => ({
      updateOne: {
        filter: { portal_id: id },
        update: {
          $set: {
            portal_id: id,
            user_status,
            email_used: email_used || '',
            signed_up_at: user_status === 'SIGNED_UP' || user_status === 'CREDENTIALS_SAVED' ? now : null,
            updated_at: now
          }
        },
        upsert: true
      }
    }));

    const result = await integrationsColl.bulkWrite(bulkOps);

    return NextResponse.json({
      success: true,
      message: `Bulk updated ${portal_ids.length} portals to ${user_status}`,
      modifiedCount: result.modifiedCount,
      upsertedCount: result.upsertedCount
    });
  } catch (error: any) {
    console.error('Error performing bulk update in MongoDB:', error);
    return NextResponse.json(
      { error: 'Failed bulk portal status update: ' + error.message },
      { status: 500 }
    );
  }
}
