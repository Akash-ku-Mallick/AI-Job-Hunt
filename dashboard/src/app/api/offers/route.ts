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
      return NextResponse.json({ offers: [], message: "Database not connected" });
    }

    const { searchParams } = new URL(request.url);
    const intentFilter = searchParams.get('intent'); // e.g. "OFFER", "INTERVIEW_INVITE"

    const query: any = {};
    if (authCheck.user?.userId) {
      query.userId = new ObjectId(authCheck.user.userId);
    }
    if (intentFilter) {
      query["classification.intent"] = intentFilter;
    } else {
      // Return offers, interviews, rejections, and bounces (exclude raw updates / auto-replies by default if requested)
      query["classification.intent"] = { $in: ["OFFER", "INTERVIEW_INVITE", "REJECTION", "BOUNCE"] };
    }

    const receivedEmails = await db.collection('received_emails')
      .find(query)
      .sort({ dateReceived: -1 })
      .toArray();

    // Map matchedJobId to actual job details
    const offers = [];
    for (const email of receivedEmails) {
      let matchedJob = null;
      if (email.matchedJobId) {
        matchedJob = await db.collection('jobs').findOne({ _id: email.matchedJobId });
      }
      
      offers.push({
        _id: email._id.toString(),
        messageId: email.messageId,
        threadId: email.threadId,
        fromAddress: email.fromAddress,
        fromName: email.fromName,
        subject: email.subject,
        dateReceived: email.dateReceived,
        bodySnippet: email.bodySnippet,
        classification: email.classification,
        job: matchedJob ? {
          _id: matchedJob._id.toString(),
          Title: matchedJob.Title,
          Company: matchedJob.Company,
          Status: matchedJob.Status,
          ReferenceURL: matchedJob.ReferenceURL
        } : null
      });
    }

    return NextResponse.json({ offers });
  } catch (error: any) {
    console.error("Error fetching offers:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
