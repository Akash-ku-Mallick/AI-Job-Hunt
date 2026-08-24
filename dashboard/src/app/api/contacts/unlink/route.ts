import { NextResponse } from 'next/server';
import { getDb } from '@/app/lib/db';
import { ObjectId } from 'mongodb';

export async function POST(request: Request) {
  try {
    const { contactId, jobId, refUrl } = await request.json();

    if (!contactId) {
      return NextResponse.json({ error: "Contact ID is required" }, { status: 400 });
    }

    const db = await getDb();
    if (!db) {
      return NextResponse.json({ error: "Database not connected" }, { status: 500 });
    }

    const updateValues: string[] = [];
    if (jobId) updateValues.push(jobId);
    if (refUrl) updateValues.push(refUrl);

    if (updateValues.length === 0) {
      return NextResponse.json({ error: "Job ID or Reference URL is required to unlink" }, { status: 400 });
    }

    // Update recruiter document by adding the Job Identifier(s) to unlinkedJobIds array
    const result = await db.collection('hr_contacts').updateOne(
      { _id: new ObjectId(contactId) },
      {
        $addToSet: {
          unlinkedJobIds: { $each: updateValues }
        } as any
      }
    );

    if (result.matchedCount === 0) {
      return NextResponse.json({ error: "HR contact not found" }, { status: 404 });
    }

    // Log activity
    const contact = await db.collection('hr_contacts').findOne({ _id: new ObjectId(contactId) });
    const contactName = contact ? `${contact.firstName} ${contact.lastName}` : "Recruiter";
    
    await db.collection('activity_logs').insertOne({
      type: "CONTACT_UNLINKED",
      title: `Recruiter Unlinked: ${contactName}`,
      description: `Broke the association between recruiter '${contactName}' and job listing in pipeline.`,
      metadata: {
        contactId,
        contactName,
        jobId,
        refUrl
      },
      color: "slate",
      timestamp: new Date(),
      date_str: new Date().toISOString().split('T')[0]
    });

    return NextResponse.json({
      success: true,
      message: "Recruiter successfully unlinked from job.",
      modifiedCount: result.modifiedCount
    });
  } catch (error: any) {
    console.error("Error unlinking contact:", error);
    return NextResponse.json({ error: error.message || "Failed to unlink contact" }, { status: 500 });
  }
}
