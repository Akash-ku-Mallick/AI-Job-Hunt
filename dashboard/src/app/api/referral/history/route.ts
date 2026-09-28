import { requireAuth } from '@/app/lib/auth';
import { NextResponse } from 'next/server';
import { getDb } from '@/app/lib/db';
import path from 'path';
import fs from 'fs';

export async function GET(request: Request) {
  const authCheck = await requireAuth(request);
  if (authCheck.errorResponse) return authCheck.errorResponse;

  try {
    const db = await getDb();
    let records: any[] = [];

    if (db) {
      try {
        const mongoRecords = await db.collection('referrals').find().sort({ updatedAt: -1, createdAt: -1 }).toArray();
        records = mongoRecords.map((r: any) => ({ ...r, _id: String(r._id) }));
      } catch (e) {
        console.warn('MongoDB referral fetch error, falling back to local file:', e);
      }
    }

    if (!records || records.length === 0) {
      const rootDir = path.join(process.cwd(), '..');
      const jsonPath = path.join(rootDir, 'frontend_referrals.json');
      if (fs.existsSync(jsonPath)) {
        try {
          const fileData = fs.readFileSync(jsonPath, 'utf-8');
          records = JSON.parse(fileData);
        } catch (e) {}
      }
    }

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
