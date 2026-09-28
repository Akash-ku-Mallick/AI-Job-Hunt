import { requireAuth } from '@/app/lib/auth';
import { NextResponse } from 'next/server';
import { getDb } from '@/app/lib/db';
import path from 'path';
import fs from 'fs';

export async function POST(request: Request) {
  const authCheck = await requireAuth(request);
  if (authCheck.errorResponse) return authCheck.errorResponse;

  try {
    const { referenceUrl, channel, to, subject, body } = await request.json();

    if (!referenceUrl || !body) {
      return NextResponse.json({ error: 'referenceUrl and body are required.' }, { status: 400 });
    }

    const db = await getDb();
    let jobDoc: any = null;

    if (db) {
      try {
        jobDoc = await db.collection('jobs').findOne({ ReferenceURL: referenceUrl });
      } catch (e) {}
    }

    const rootDir = path.join(process.cwd(), '..');
    const jsonPath = path.join(rootDir, 'frontend_jobs.json');
    let localJobs: any[] = [];
    if (fs.existsSync(jsonPath)) {
      try {
        localJobs = JSON.parse(fs.readFileSync(jsonPath, 'utf-8'));
      } catch (e) {}
    }

    if (!jobDoc) {
      jobDoc = localJobs.find((j: any) => j.ReferenceURL === referenceUrl || j.url === referenceUrl);
    }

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

    // Save to Mongo
    if (db) {
      try {
        await db.collection('jobs').replaceOne({ ReferenceURL: referenceUrl }, jobDoc, { upsert: true });
      } catch (e) {}
    }

    // Save to file
    const localIdx = localJobs.findIndex((j: any) => j.ReferenceURL === referenceUrl || j.url === referenceUrl);
    if (localIdx !== -1) {
      localJobs[localIdx] = jobDoc;
    } else {
      localJobs.unshift(jobDoc);
    }
    fs.writeFileSync(jsonPath, JSON.stringify(localJobs, null, 2), 'utf-8');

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
