import { NextResponse } from 'next/server';
import { getDb } from '@/app/lib/db';
import { ObjectId } from 'mongodb';
import fs from 'fs';
import path from 'path';

export async function DELETE(request: Request) {
  try {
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

    // 1. Fetch the job details first so we can remove it from frontend_jobs.json by ReferenceURL / Title & Company
    let jobToDelete: any = null;
    if (id && ObjectId.isValid(id)) {
      jobToDelete = await db.collection('jobs').findOne({ _id: new ObjectId(id) });
    } else if (refUrl) {
      jobToDelete = await db.collection('jobs').findOne({ ReferenceURL: refUrl });
    }

    if (!jobToDelete) {
      return NextResponse.json({ error: "Job not found in database" }, { status: 404 });
    }

    const targetRefUrl = jobToDelete.ReferenceURL || refUrl || "";
    const targetTitle = jobToDelete.Title || "";
    const targetCompany = jobToDelete.Company || "";

    // 2. Delete from MongoDB jobs collection
    let deleteResult;
    if (id && ObjectId.isValid(id)) {
      deleteResult = await db.collection('jobs').deleteOne({ _id: new ObjectId(id) });
    } else {
      deleteResult = await db.collection('jobs').deleteOne({ ReferenceURL: targetRefUrl });
    }

    // 3. Sync deletion to frontend_jobs.json
    const jobsPath = path.join(process.cwd(), '..', 'frontend_jobs.json');
    if (fs.existsSync(jobsPath)) {
      try {
        const fileContent = fs.readFileSync(jobsPath, 'utf8');
        const jobs = JSON.parse(fileContent);
        
        // Filter out the job
        const filteredJobs = jobs.filter((j: any) => {
          const jRef = j.ReferenceURL || j.url || "";
          if (targetRefUrl && jRef === targetRefUrl) return false;
          if (j.Title === targetTitle && j.Company === targetCompany) return false;
          return true;
        });

        fs.writeFileSync(jobsPath, JSON.stringify(filteredJobs, null, 2), 'utf8');
        console.log(`Deleted job from frontend_jobs.json. Remaining: ${filteredJobs.length}`);
      } catch (fileErr) {
        console.error("Failed to sync deletion to frontend_jobs.json:", fileErr);
      }
    }

    // 4. Log into activity_logs
    await db.collection('activity_logs').insertOne({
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
