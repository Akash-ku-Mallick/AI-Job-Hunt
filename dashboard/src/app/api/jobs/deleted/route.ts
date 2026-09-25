import { NextResponse } from 'next/server';
import { getDb } from '@/app/lib/db';
import { ObjectId } from 'mongodb';
import { requireAuth } from '@/app/lib/auth';
import fs from 'fs';
import path from 'path';

export async function GET(request: Request) {
  try {
    // Job data is per user: without a valid session return 401 (the client refreshes and retries)
    const { user: authUser, errorResponse: authError } = await requireAuth(request);
    if (authError) return authError;
    const db = await getDb();
    const { searchParams } = new URL(request.url);

    const page = Math.max(1, parseInt(searchParams.get('page') || '1', 10) || 1);
    const pageSize = Math.max(1, Math.min(200, parseInt(searchParams.get('pageSize') || searchParams.get('limit') || '12', 10) || 12));
    const search = (searchParams.get('search') || '').trim();
    const deletionReason = (searchParams.get('deletionReason') || searchParams.get('reason') || 'ALL').toLowerCase();
    const subReason = (searchParams.get('subReason') || 'ALL').toLowerCase();
    const sortBy = (searchParams.get('sortBy') || 'deletedAt').toLowerCase();
    const sortOrder = (searchParams.get('sortOrder') || 'desc').toLowerCase();

    if (!db) {
      // Fallback from frontend_jobs.json
      const jobsPath = path.join(process.cwd(), '..', 'frontend_jobs.json');
      let fileJobs: any[] = [];
      if (fs.existsSync(jobsPath)) {
        try {
          fileJobs = JSON.parse(fs.readFileSync(jobsPath, 'utf8'));
        } catch (e) {}
      }

      let deletedJobs = fileJobs.filter((job: any) => {
        if (!job.isDeleted) return false;
        if (deletionReason !== 'all' && (job.deletionReason || '').toLowerCase() !== deletionReason) {
          return false;
        }
        if (subReason !== 'all' && (job.subReason || '').toLowerCase() !== subReason) {
          return false;
        }
        if (search) {
          const s = search.toLowerCase();
          const title = (job.Title || job.title || '').toLowerCase();
          const company = (job.Company || job.company || '').toLowerCase();
          const loc = (job.Location || job.location || '').toLowerCase();
          if (!title.includes(s) && !company.includes(s) && !loc.includes(s)) return false;
        }
        return true;
      });

      const total = deletedJobs.length;
      const totalPages = Math.ceil(total / pageSize) || 1;
      const paginated = deletedJobs.slice((page - 1) * pageSize, page * pageSize);

      return NextResponse.json({
        jobs: paginated,
        total,
        page,
        pageSize,
        totalPages,
        source: 'file'
      });
    }

    const query: any = {
      isDeleted: true
    };

    if (authUser) {
      query.userId = new ObjectId(authUser.userId);
    }

    if (deletionReason && deletionReason !== 'all') {
      query.deletionReason = deletionReason;
    }

    if (subReason && subReason !== 'all') {
      query.subReason = subReason;
    }

    if (search) {
      const searchRegex = { $regex: search, $options: 'i' };
      query.$or = [
        { Title: searchRegex },
        { title: searchRegex },
        { Company: searchRegex },
        { company: searchRegex },
        { Location: searchRegex },
        { location: searchRegex }
      ];
    }

    const order = sortOrder === 'asc' ? 1 : -1;
    const sort: any = {};
    if (sortBy === 'score') {
      sort.Score = order;
    } else {
      sort.deletedAt = order;
      sort.updated_at = order;
      sort._id = order;
    }

    const total = await db.collection('jobs').countDocuments(query);
    const totalPages = Math.ceil(total / pageSize) || 1;
    const skip = (page - 1) * pageSize;

    const jobs = await db.collection('jobs')
      .find(query)
      .sort(sort)
      .skip(skip)
      .limit(pageSize)
      .toArray();

    return NextResponse.json({
      jobs,
      total,
      page,
      pageSize,
      totalPages,
      source: 'mongodb'
    });
  } catch (error: any) {
    console.error("Error fetching deleted jobs:", error);
    return NextResponse.json({ error: error.message || "Failed to fetch deleted jobs" }, { status: 500 });
  }
}
