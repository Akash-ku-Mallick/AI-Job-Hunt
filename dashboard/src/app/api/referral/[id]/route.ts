import { requireAuth } from '@/app/lib/auth';
import { NextResponse } from 'next/server';
import { getDb } from '@/app/lib/db';
import { ObjectId } from 'mongodb';
import path from 'path';
import fs from 'fs';

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const authCheck = await requireAuth(request);
  if (authCheck.errorResponse) return authCheck.errorResponse;

  try {
    const { id } = await params;
    const db = await getDb();
    let record: any = null;

    if (db) {
      try {
        const query: any = ObjectId.isValid(id) ? { _id: new ObjectId(id) } : { _id: id };
        record = await db.collection('referrals').findOne(query);
        if (record) {
          record._id = String(record._id);
        }
      } catch (e) {
        console.warn('Mongo findOne error:', e);
      }
    }

    if (!record) {
      const rootDir = path.join(process.cwd(), '..');
      const jsonPath = path.join(rootDir, 'frontend_referrals.json');
      if (fs.existsSync(jsonPath)) {
        try {
          const fileData = fs.readFileSync(jsonPath, 'utf-8');
          const records = JSON.parse(fileData);
          record = records.find((item: any) => String(item._id) === String(id));
        } catch (e) {}
      }
    }

    if (!record) {
      return NextResponse.json({ error: 'Referral record not found.' }, { status: 404 });
    }

    return NextResponse.json({
      success: true,
      referral: record,
    });
  } catch (error: any) {
    console.error('Error fetching single referral:', error);
    return NextResponse.json({ error: error.message || 'Failed to fetch referral record.' }, { status: 500 });
  }
}
