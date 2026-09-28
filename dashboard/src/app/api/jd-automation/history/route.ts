import { requireAuth } from '@/app/lib/auth';
import { NextResponse } from 'next/server';
import { getDb } from '@/app/lib/db';
import fs from 'fs';
import path from 'path';
export async function GET(request: Request) {
  const authCheck = await requireAuth(request);
  if (authCheck.errorResponse) return authCheck.errorResponse;

  try {
    let jobsList: any[] = [];
    const authUser = await (await import('@/app/lib/auth')).getAuthUser(request);
    const query: any = {};
    if (authUser) {
      query.userId = new (await import('mongodb')).ObjectId(authUser.userId);
    }

    // 1. Try fetching from MongoDB first
    try {
      const db = await getDb();
      if (db) {
        jobsList = await db.collection('jobs')
          .find(query)
          .sort({ updated_at: -1, _id: -1 })
          .toArray();
      }
    } catch (dbErr) {
      console.warn("MongoDB fetch for JD history failed:", dbErr);
    }

    // 2. Fallback or merge with frontend_jobs.json if DB returned empty
    if (jobsList.length === 0) {
      const jobsFilePath = path.join(process.cwd(), '..', 'frontend_jobs.json');
      if (fs.existsSync(jobsFilePath)) {
        try {
          const raw = fs.readFileSync(jobsFilePath, 'utf-8');
          jobsList = JSON.parse(raw);
          // Reverse to put latest first
          if (Array.isArray(jobsList)) {
            jobsList = jobsList.reverse();
          }
        } catch (fileErr) {
          console.error("Error reading frontend_jobs.json:", fileErr);
        }
      }
    }

    return NextResponse.json({ success: true, count: jobsList.length, jobs: jobsList });
  } catch (error: any) {
    console.error("Error fetching JD history:", error);
    return NextResponse.json({ error: error.message || "Failed to fetch history" }, { status: 500 });
  }
}
