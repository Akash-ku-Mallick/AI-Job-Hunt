import { NextResponse } from 'next/server';
import { getDb } from '@/app/lib/db';
import { ObjectId } from 'mongodb';
import { getAuthUser } from '@/app/lib/auth';
import fs from 'fs';
import path from 'path';

export async function GET(request: Request) {
  try {
    const authUser = await getAuthUser(request);
    const db = await getDb();

    if (!db) {
      // Fallback to reading frontend_jobs.json
      const jobsPath = path.join(process.cwd(), '..', 'frontend_jobs.json');
      let fileJobs: any[] = [];
      if (fs.existsSync(jobsPath)) {
        try {
          fileJobs = JSON.parse(fs.readFileSync(jobsPath, 'utf8'));
        } catch (e) {}
      }
      return NextResponse.json({ jobs: fileJobs, total: fileJobs.length, source: 'file' });
    }

    const query: any = {};
    if (authUser) {
      query.userId = new ObjectId(authUser.userId);
    }

    const jobs = await db.collection('jobs')
      .find(query)
      .sort({ updated_at: -1, _id: -1 })
      .toArray();

    return NextResponse.json({ jobs, total: jobs.length, source: 'mongodb' });
  } catch (error: any) {
    console.error("Error fetching jobs:", error);
    return NextResponse.json({ error: error.message || "Failed to fetch jobs" }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    const authUser = await getAuthUser(request);
    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');
    const refUrl = searchParams.get('refUrl');

    if (!id && !refUrl) {
      return NextResponse.json({ error: "Job ID or ReferenceURL is required" }, { status: 400 });
    }

    const db = await getDb();
    if (!db) {
      return NextResponse.json({ error: "Database not connected" }, { status: 500 });
    }

    const query: any = {};
    if (id && ObjectId.isValid(id)) {
      query._id = new ObjectId(id);
    } else if (refUrl) {
      query.ReferenceURL = refUrl;
    }

    if (authUser) {
      query.userId = new ObjectId(authUser.userId);
    }

    // 1. Fetch the job details
    const jobToDelete = await db.collection('jobs').findOne(query);
    if (!jobToDelete) {
      return NextResponse.json({ error: "Job not found in database or unauthorized" }, { status: 404 });
    }

    const targetRefUrl = jobToDelete.ReferenceURL || refUrl || "";
    const targetTitle = jobToDelete.Title || "";
    const targetCompany = jobToDelete.Company || "";

    // 2. Delete from MongoDB jobs collection
    const deleteResult = await db.collection('jobs').deleteOne({ _id: jobToDelete._id });

    // 3. Sync deletion to frontend_jobs.json
    const jobsPath = path.join(process.cwd(), '..', 'frontend_jobs.json');
    if (fs.existsSync(jobsPath)) {
      try {
        const fileContent = fs.readFileSync(jobsPath, 'utf8');
        const jobs = JSON.parse(fileContent);
        const filteredJobs = jobs.filter((j: any) => {
          const jRef = j.ReferenceURL || j.url || "";
          if (targetRefUrl && jRef === targetRefUrl) return false;
          if (j.Title === targetTitle && j.Company === targetCompany) return false;
          return true;
        });
        fs.writeFileSync(jobsPath, JSON.stringify(filteredJobs, null, 2), 'utf8');
      } catch (fileErr) {
        console.error("Failed to sync deletion to frontend_jobs.json:", fileErr);
      }
    }

    // 4. Log into activity_logs with userId
    await db.collection('activity_logs').insertOne({
      userId: authUser ? new ObjectId(authUser.userId) : jobToDelete.userId,
      type: "JOB_DELETED",
      title: `Job Removed: ${targetCompany}`,
      description: `Removed job posting for '${targetTitle}' at ${targetCompany}.`,
      metadata: {
        company: targetCompany,
        jobTitle: targetTitle,
        refUrl: targetRefUrl
      },
      color: "slate",
      timestamp: new Date(),
      date_str: new Date().toISOString().split('T')[0]
    });

    return NextResponse.json({ 
      success: true, 
      message: "Job deleted successfully", 
      deletedCount: deleteResult.deletedCount 
    });
  } catch (error: any) {
    console.error("Error deleting job:", error);
    return NextResponse.json({ error: error.message || "Failed to delete job" }, { status: 500 });
  }
}
