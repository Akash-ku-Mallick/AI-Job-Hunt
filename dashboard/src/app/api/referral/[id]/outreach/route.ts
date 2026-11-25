import { requireAuth } from '@/app/lib/auth';
import { NextResponse } from 'next/server';
import { getDb } from '@/app/lib/db';
import { ObjectId } from 'mongodb';
import path from 'path';
import fs from 'fs';

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const authCheck = await requireAuth(request);
  if (authCheck.errorResponse) return authCheck.errorResponse;

  try {
    const { id } = await params;
    const { channel, to, subject, body, status } = await request.json();

    const db = await getDb();
    let record: any = null;

    if (db) {
      try {
        const query: any = ObjectId.isValid(id) ? { _id: new ObjectId(id) } : { _id: id };
        record = await db.collection('referrals').findOne(query);
      } catch (e) {}
    }

    const rootDir = path.join(process.cwd(), '..');
    const jsonPath = path.join(rootDir, 'frontend_referrals.json');
    let localRecords: any[] = [];
    if (fs.existsSync(jsonPath)) {
      try {
        localRecords = JSON.parse(fs.readFileSync(jsonPath, 'utf-8'));
      } catch (e) {}
    }

    if (!record) {
      record = localRecords.find((item: any) => String(item._id) === String(id));
    }

    if (!record) {
      return NextResponse.json({ error: 'Referral record not found.' }, { status: 404 });
    }

    record._id = String(record._id);

    if (!record.outreach_history) record.outreach_history = [];
    record.outreach_history.push({
      channel: channel || 'manual',
      to: to || record.refereeProfile?.scrapedEmail || 'LinkedIn DM',
      subject: subject || `Referral Request - ${record.jobTitle}`,
      body: body || record.currentPitch,
      sentAt: new Date().toISOString()
    });

    if (status) {
      record.status = status;
    } else if (record.status === 'Scrapped') {
      record.status = 'Reached';
    } else if (record.status === 'Reached') {
      record.status = 'Followed Back';
    }

    record.updatedAt = new Date().toISOString();

    // Save to Mongo
    if (db) {
      try {
        const mongoDoc = { ...record };
        if (ObjectId.isValid(id)) mongoDoc._id = new ObjectId(id);
        const filterQ: any = ObjectId.isValid(id) ? { _id: new ObjectId(id) } : { _id: id };
        await db.collection('referrals').replaceOne(filterQ, mongoDoc, { upsert: true });
      } catch (e) {}
    }

    // Save to file
    const localIdx = localRecords.findIndex((item: any) => String(item._id) === String(id));
    if (localIdx !== -1) {
      localRecords[localIdx] = record;
    } else {
      localRecords.unshift(record);
    }
    fs.writeFileSync(jsonPath, JSON.stringify(localRecords, null, 2), 'utf-8');

    return NextResponse.json({
      success: true,
      referral: record,
      message: `Outreach recorded. Status updated to ${record.status}.`
    });

  } catch (error: any) {
    console.error('Error recording outreach:', error);
    return NextResponse.json({ error: error.message || 'Failed to log outreach.' }, { status: 500 });
  }
}
