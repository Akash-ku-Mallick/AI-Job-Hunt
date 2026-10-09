import { requireAuth } from '@/app/lib/auth';
import { NextResponse } from 'next/server';
import { getDb } from '@/app/lib/db';
import { ObjectId } from 'mongodb';

export async function POST(request: Request) {
  const authCheck = await requireAuth(request);
  if (authCheck.errorResponse) return authCheck.errorResponse;

  try {
    const { referenceUrl, channel, to, subject, body } = await request.json();

    if (!referenceUrl || !body) {
      return NextResponse.json({ error: 'referenceUrl and body are required.' }, { status: 400 });
    }

    const db = await getDb();
    if (!db) {
      return NextResponse.json({ error: 'Database not connected' }, { status: 503 });
    }

    const jobQuery: any = { ReferenceURL: referenceUrl };
    if (authCheck.user?.userId) {
      jobQuery.userId = new ObjectId(authCheck.user.userId);
    }

    let jobDoc: any = await db.collection('jobs').findOne(jobQuery);

    if (!jobDoc) {
      return NextResponse.json({ error: 'Job record not found.' }, { status: 404 });
    }

    if (!jobDoc.outreach_history) jobDoc.outreach_history = [];

    const newLog = {
      channel: channel || 'linkedin',
      to: to || jobDoc.ContactEmail || 'LinkedIn Outreach',
      subject: subject || `Outreach for ${jobDoc.Title} @ ${jobDoc.Company}`,
      body,
      sentAt: new Date().toISOString()
    };

    jobDoc.outreach_history.push(newLog);
    jobDoc.Status = 'Outreach Sent';
    jobDoc.updated_at = new Date().toISOString();

    // Save to Mongo — scope to the same user's job
    try {
      await db.collection('jobs').replaceOne(jobQuery, jobDoc, { upsert: false });
    } catch (e) {}

    return NextResponse.json({
      success: true,
      message: `${channel || 'LinkedIn'} outreach logged successfully. Status set to "Outreach Sent".`,
      job: jobDoc
    });

  } catch (error: any) {
    console.error('Error logging JD outreach:', error);
    return NextResponse.json({ error: error.message || 'Failed to log outreach.' }, { status: 500 });
  }
}
