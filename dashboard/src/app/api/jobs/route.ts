import { NextResponse } from 'next/server';
import { getDb } from '@/app/lib/db';
import { ObjectId } from 'mongodb';
import { requireAuth } from '@/app/lib/auth';
import fs from 'fs';
import path from 'path';

function parseJobDate(val: any): Date | null {
  if (!val) return null;
  if (val instanceof Date) return isNaN(val.getTime()) ? null : val;
  const d = new Date(val);
  if (!isNaN(d.getTime())) return d;
  const str = String(val).toLowerCase();
  const now = new Date();
  if (str.includes('day')) {
    const days = parseInt(str.match(/\d+/)?.[0] || '1', 10);
    return new Date(now.getTime() - days * 86400000);
  }
  if (str.includes('week')) {
    const weeks = parseInt(str.match(/\d+/)?.[0] || '1', 10);
    return new Date(now.getTime() - weeks * 7 * 86400000);
  }
  if (str.includes('month')) {
    const months = parseInt(str.match(/\d+/)?.[0] || '1', 10);
    return new Date(now.getTime() - months * 30 * 86400000);
  }
  if (str.includes('hour')) {
    const hours = parseInt(str.match(/\d+/)?.[0] || '1', 10);
    return new Date(now.getTime() - hours * 3600000);
  }
  return null;
}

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
    const status = (searchParams.get('status') || 'ALL').toUpperCase();
    const source = (searchParams.get('source') || 'ALL').toUpperCase();
    const sortBy = (searchParams.get('sortBy') || 'date').toLowerCase(); // 'score' | 'date'
    const sortOrder = (searchParams.get('sortOrder') || 'desc').toLowerCase(); // 'asc' | 'desc'
    const dateField = (searchParams.get('dateField') || 'posted').toLowerCase(); // 'posted' | 'scraped'
    const dateType = (searchParams.get('dateType') || 'all').toLowerCase(); // 'all' | 'exact' | 'range'
    const exactDate = searchParams.get('exactDate') || ''; // YYYY-MM-DD
    const startDate = searchParams.get('startDate') || ''; // YYYY-MM-DD
    const endDate = searchParams.get('endDate') || ''; // YYYY-MM-DD
    const deletedParam = searchParams.get('deleted') || searchParams.get('isDeleted');
    const isDeletedQuery = deletedParam === 'true';
    const deletionReasonFilter = searchParams.get('deletionReason') || searchParams.get('reason');

    if (!db) {
      // Fallback to reading frontend_jobs.json
      const jobsPath = path.join(process.cwd(), '..', 'frontend_jobs.json');
      let fileJobs: any[] = [];
      if (fs.existsSync(jobsPath)) {
        try {
          fileJobs = JSON.parse(fs.readFileSync(jobsPath, 'utf8'));
        } catch (e) {}
      }

      // Filter in-memory
      let filtered = fileJobs.filter((job: any) => {
        // Soft delete filter
        if (isDeletedQuery) {
          if (!job.isDeleted) return false;
          if (deletionReasonFilter && deletionReasonFilter !== 'ALL' && job.deletionReason !== deletionReasonFilter) {
            return false;
          }
        } else {
          if (job.isDeleted) return false;
        }

        const title = (job.Title || job.title || '').toLowerCase();
        const company = (job.Company || job.company || '').toLowerCase();
        const loc = (job.Location || job.location || '').toLowerCase();
        if (search) {
          const s = search.toLowerCase();
          if (!title.includes(s) && !company.includes(s) && !loc.includes(s)) return false;
        }

        if (status !== 'ALL') {
          const st = (job.Status || '').toUpperCase();
          if (status === 'FILTERED' && !st.includes('FILTERED') && !st.includes('SCRAPED')) return false;
          if (status === 'AUTO-APPLIED' && !st.includes('AUTO-APPLIED') && !job.autoApplied) return false;
          if (status === 'OUTREACH SENT' && !st.includes('OUTREACH SENT') && (!job.sent_emails || job.sent_emails.length === 0)) return false;
          if (status === 'ENRICHED' && !st.includes('ENRICHED')) return false;
          if (status === 'PENDING' && !st.includes('PENDING') && st) return false;
        }

        if (source !== 'ALL') {
          const src = (job.Source || job.source || (job.ReferenceURL?.includes('linkedin') ? 'linkedin' : job.ReferenceURL?.includes('hirist') ? 'hirist' : job.ReferenceURL?.includes('naukri') ? 'naukri' : 'indeed')).toLowerCase();
          if (source === 'LINKEDIN' && !src.includes('linkedin')) return false;
          if (source === 'INDEED' && !src.includes('indeed')) return false;
          if (source === 'HIRIST' && !src.includes('hirist')) return false;
          if (source === 'NAUKRI' && !src.includes('naukri')) return false;
        }

        if (dateType === 'exact' && exactDate) {
          const rawDate = dateField === 'scraped' 
            ? (job.created_at || job.updated_at || job.scraped_at) 
            : (job.DatePosted || job.date_posted);
          const parsed = parseJobDate(rawDate);
          if (!parsed) return false;
          const ymd = parsed.toISOString().split('T')[0];
          if (ymd !== exactDate) return false;
        } else if (dateType === 'range' && (startDate || endDate)) {
          const rawDate = dateField === 'scraped' 
            ? (job.created_at || job.updated_at || job.scraped_at) 
            : (job.DatePosted || job.date_posted);
          const parsed = parseJobDate(rawDate);
          if (!parsed) return false;
          const ymd = parsed.toISOString().split('T')[0];
          if (startDate && ymd < startDate) return false;
          if (endDate && ymd > endDate) return false;
        }

        return true;
      });

      // Sort in-memory
      filtered.sort((a: any, b: any) => {
        if (sortBy === 'score') {
          const scoreA = typeof a.Score === 'number' ? a.Score : 0;
          const scoreB = typeof b.Score === 'number' ? b.Score : 0;
          return sortOrder === 'asc' ? scoreA - scoreB : scoreB - scoreA;
        } else {
          // Date sort
          const rawDateA = dateField === 'scraped' 
            ? (a.created_at || a.updated_at || a.scraped_at) 
            : (a.DatePosted || a.date_posted);
          const rawDateB = dateField === 'scraped' 
            ? (b.created_at || b.updated_at || b.scraped_at) 
            : (b.DatePosted || b.date_posted);
          const parsedA = parseJobDate(rawDateA)?.getTime() || 0;
          const parsedB = parseJobDate(rawDateB)?.getTime() || 0;
          return sortOrder === 'asc' ? parsedA - parsedB : parsedB - parsedA;
        }
      });

      const total = filtered.length;
      const totalPages = Math.ceil(total / pageSize) || 1;
      const paginated = filtered.slice((page - 1) * pageSize, page * pageSize);

      return NextResponse.json({
        jobs: paginated,
        total,
        page,
        pageSize,
        totalPages,
        source: 'file'
      });
    }

    // Build MongoDB query
    const query: any = {};
    if (authUser) {
      query.userId = new ObjectId(authUser.userId);
    }

    // Soft delete filtering
    if (isDeletedQuery) {
      query.isDeleted = true;
      if (deletionReasonFilter && deletionReasonFilter !== 'ALL') {
        query.deletionReason = deletionReasonFilter;
      }
    } else {
      query.isDeleted = { $ne: true };
    }

    // Search filter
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

    // Status filter
    if (status && status !== 'ALL') {
      if (status === 'FILTERED') {
        query.$or = [
          { Status: { $regex: 'FILTERED|SCRAPED', $options: 'i' } },
          { Status: null },
          { Status: { $exists: false } }
        ];
      } else if (status === 'AUTO-APPLIED') {
        query.$or = [
          { Status: { $regex: 'AUTO-APPLIED', $options: 'i' } },
          { autoApplied: true }
        ];
      } else if (status === 'OUTREACH SENT') {
        query.$or = [
          { Status: { $regex: 'OUTREACH SENT', $options: 'i' } },
          { sent_emails: { $exists: true, $not: { $size: 0 } } }
        ];
      } else if (status === 'ENRICHED') {
        query.Status = { $regex: 'ENRICHED', $options: 'i' };
      } else if (status === 'PENDING') {
        query.$or = [
          { Status: { $regex: 'PENDING', $options: 'i' } },
          { Status: null },
          { Status: '' }
        ];
      } else {
        query.Status = { $regex: status, $options: 'i' };
      }
    }

    // Source filter
    if (source && source !== 'ALL') {
      if (source === 'LINKEDIN') {
        query.$or = [
          { Source: { $regex: 'linkedin', $options: 'i' } },
          { source: { $regex: 'linkedin', $options: 'i' } },
          { ReferenceURL: { $regex: 'linkedin', $options: 'i' } }
        ];
      } else if (source === 'INDEED') {
        query.$or = [
          { Source: { $regex: 'indeed', $options: 'i' } },
          { source: { $regex: 'indeed', $options: 'i' } },
          { ReferenceURL: { $regex: 'indeed', $options: 'i' } }
        ];
      } else if (source === 'HIRIST') {
        query.$or = [
          { Source: { $regex: 'hirist', $options: 'i' } },
          { source: { $regex: 'hirist', $options: 'i' } },
          { ReferenceURL: { $regex: 'hirist', $options: 'i' } }
        ];
      } else if (source === 'NAUKRI') {
        query.$or = [
          { Source: { $regex: 'naukri', $options: 'i' } },
          { source: { $regex: 'naukri', $options: 'i' } },
          { ReferenceURL: { $regex: 'naukri', $options: 'i' } }
        ];
      }
    }

    // Date filter
    if (dateType === 'exact' && exactDate) {
      if (dateField === 'scraped') {
        const start = new Date(`${exactDate}T00:00:00.000Z`);
        const end = new Date(`${exactDate}T23:59:59.999Z`);
        query.$or = [
          { created_at: { $gte: start, $lte: end } },
          { updated_at: { $gte: start, $lte: end } }
        ];
      } else {
        query.$or = [
          { DatePosted: { $regex: `^${exactDate}`, $options: 'i' } },
          { date_posted: { $regex: `^${exactDate}`, $options: 'i' } }
        ];
      }
    } else if (dateType === 'range' && (startDate || endDate)) {
      if (dateField === 'scraped') {
        const dateCond: any = {};
        if (startDate) dateCond.$gte = new Date(`${startDate}T00:00:00.000Z`);
        if (endDate) dateCond.$lte = new Date(`${endDate}T23:59:59.999Z`);
        query.$or = [
          { created_at: dateCond },
          { updated_at: dateCond }
        ];
      } else {
        const dateClauses: any[] = [];
        if (startDate) {
          dateClauses.push({
            $or: [
              { DatePosted: { $gte: startDate } },
              { date_posted: { $gte: startDate } }
            ]
          });
        }
        if (endDate) {
          dateClauses.push({
            $or: [
              { DatePosted: { $lte: endDate + 'T23:59:59' } },
              { date_posted: { $lte: endDate + 'T23:59:59' } },
              { DatePosted: { $lte: endDate } },
              { date_posted: { $lte: endDate } }
            ]
          });
        }
        if (dateClauses.length > 0) {
          query.$and = (query.$and || []).concat(dateClauses);
        }
      }
    }

    // Build MongoDB sort
    const order = sortOrder === 'asc' ? 1 : -1;
    const sort: any = {};

    if (sortBy === 'score') {
      sort.Score = order;
      sort.updated_at = -1;
      sort._id = -1;
    } else {
      if (dateField === 'scraped') {
        sort.updated_at = order;
        sort.created_at = order;
        sort._id = order;
      } else {
        sort.DatePosted = order;
        sort.date_posted = order;
        sort._id = order;
      }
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
    console.error("Error fetching jobs:", error);
    return NextResponse.json({ error: error.message || "Failed to fetch jobs" }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    // Job data is per user: without a valid session return 401 (the client refreshes and retries)
    const { user: authUser, errorResponse: authError } = await requireAuth(request);
    if (authError) return authError;
    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');
    const refUrl = searchParams.get('refUrl');
    let reason = searchParams.get('reason') || 'manual_reject';
    let subReason = searchParams.get('subReason') || 'general_dislike';
    let customNote = searchParams.get('customNote') || '';
    let isPermanent = searchParams.get('permanent') === 'true' || searchParams.get('mode') === 'permanent';

    // Check optional JSON body for rich feedback options
    try {
      if (request.headers.get('content-type')?.includes('application/json')) {
        const body = await request.json();
        if (body.reason) reason = body.reason;
        if (body.subReason) subReason = body.subReason;
        if (body.customNote) customNote = body.customNote;
        if (body.permanent === true || body.mode === 'permanent') isPermanent = true;
      }
    } catch (_) {}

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
    const targetTitle = jobToDelete.Title || jobToDelete.title || "";
    const targetCompany = jobToDelete.Company || jobToDelete.company || "";

    // If permanent deletion requested:
    if (isPermanent) {
      // 1. Permanently delete from MongoDB
      const deleteResult = await db.collection('jobs').deleteOne({ _id: jobToDelete._id });

      // 2. Permanently remove from frontend_jobs.json
      const jobsPath = path.join(process.cwd(), '..', 'frontend_jobs.json');
      if (fs.existsSync(jobsPath)) {
        try {
          const fileContent = fs.readFileSync(jobsPath, 'utf8');
          const jobs = JSON.parse(fileContent);
          const updatedJobs = jobs.filter((j: any) => {
            const jRef = j.ReferenceURL || j.url || "";
            if (targetRefUrl && jRef === targetRefUrl) return false;
            if (targetTitle && targetCompany && j.Title === targetTitle && j.Company === targetCompany) return false;
            return true;
          });
          fs.writeFileSync(jobsPath, JSON.stringify(updatedJobs, null, 2), 'utf8');
        } catch (fileErr) {
          console.error("Failed to sync permanent deletion to frontend_jobs.json:", fileErr);
        }
      }

      // 3. Log telemetry into ai_interaction_feedback
      try {
        await db.collection('ai_interaction_feedback').insertOne({
          userId: authUser ? new ObjectId(authUser.userId) : jobToDelete.userId,
          jobId: jobToDelete._id,
          referenceUrl: targetRefUrl,
          feedback: 'NEGATIVE',
          interactionType: 'permanent_delete',
          subReason: subReason,
          customNote: customNote,
          jobMetadata: {
            title: targetTitle,
            company: targetCompany,
            score: jobToDelete.Score ?? 0,
            source: jobToDelete.Source || jobToDelete.source || 'unknown',
            datePosted: jobToDelete.DatePosted || jobToDelete.date_posted || null,
            reasoning: jobToDelete.reasoning || ''
          },
          timestamp: new Date()
        });
      } catch (telemetryErr) {
        console.warn("Failed to insert permanent deletion telemetry:", telemetryErr);
      }

      // 4. Log into activity_logs
      await db.collection('activity_logs').insertOne({
        userId: authUser ? new ObjectId(authUser.userId) : jobToDelete.userId,
        type: "JOB_PERMANENTLY_DELETED",
        title: `Job Permanently Deleted: ${targetCompany}`,
        description: `Permanently removed job posting '${targetTitle}' at ${targetCompany} (Reason: ${subReason}).`,
        metadata: {
          company: targetCompany,
          jobTitle: targetTitle,
          refUrl: targetRefUrl,
          deletionReason: reason,
          subReason,
          customNote,
          permanent: true
        },
        color: "rose",
        timestamp: new Date(),
        date_str: new Date().toISOString().split('T')[0]
      });

      return NextResponse.json({
        success: true,
        message: "Job permanently deleted successfully",
        deleteType: "permanent",
        deletedCount: deleteResult.deletedCount,
        jobId: jobToDelete._id
      });
    }

    // 2. Perform SOFT DELETE in MongoDB jobs collection
    const updateResult = await db.collection('jobs').updateOne(
      { _id: jobToDelete._id },
      {
        $set: {
          isDeleted: true,
          deletedAt: new Date(),
          deletionReason: reason,
          subReason: subReason,
          customFeedbackNote: customNote,
          updated_at: new Date()
        }
      }
    );

    // 3. Sync soft deletion to frontend_jobs.json
    const jobsPath = path.join(process.cwd(), '..', 'frontend_jobs.json');
    if (fs.existsSync(jobsPath)) {
      try {
        const fileContent = fs.readFileSync(jobsPath, 'utf8');
        const jobs = JSON.parse(fileContent);
        const updatedJobs = jobs.map((j: any) => {
          const jRef = j.ReferenceURL || j.url || "";
          if ((targetRefUrl && jRef === targetRefUrl) || (j.Title === targetTitle && j.Company === targetCompany)) {
            return {
              ...j,
              isDeleted: true,
              deletedAt: new Date().toISOString(),
              deletionReason: reason,
              subReason: subReason,
              customFeedbackNote: customNote
            };
          }
          return j;
        });
        fs.writeFileSync(jobsPath, JSON.stringify(updatedJobs, null, 2), 'utf8');
      } catch (fileErr) {
        console.error("Failed to sync soft deletion to frontend_jobs.json:", fileErr);
      }
    }

    // 4. Log interaction telemetry into ai_interaction_feedback for AI training
    try {
      await db.collection('ai_interaction_feedback').insertOne({
        userId: authUser ? new ObjectId(authUser.userId) : jobToDelete.userId,
        jobId: jobToDelete._id,
        referenceUrl: targetRefUrl,
        feedback: reason === 'forwarded_to_parser' ? 'POSITIVE' : 'NEGATIVE',
        interactionType: reason, // 'manual_reject' | 'forwarded_to_parser' | 'rejected_post_parsing'
        subReason: subReason,
        customNote: customNote,
        jobMetadata: {
          title: targetTitle,
          company: targetCompany,
          score: jobToDelete.Score ?? 0,
          source: jobToDelete.Source || jobToDelete.source || 'unknown',
          datePosted: jobToDelete.DatePosted || jobToDelete.date_posted || null,
          reasoning: jobToDelete.reasoning || ''
        },
        timestamp: new Date()
      });
    } catch (telemetryErr) {
      console.warn("Failed to insert into ai_interaction_feedback:", telemetryErr);
    }

    // 5. Log into activity_logs
    await db.collection('activity_logs').insertOne({
      userId: authUser ? new ObjectId(authUser.userId) : jobToDelete.userId,
      type: reason === 'forwarded_to_parser' ? "JOB_FORWARDED" : "JOB_DELETED",
      title: reason === 'forwarded_to_parser' ? `Forwarded to Parser: ${targetCompany}` : `Job Soft-Deleted: ${targetCompany}`,
      description: reason === 'forwarded_to_parser' 
        ? `Forwarded '${targetTitle}' at ${targetCompany} to JD Automation Suite.`
        : `Soft-deleted job posting '${targetTitle}' at ${targetCompany} (Reason: ${subReason}).`,
      metadata: {
        company: targetCompany,
        jobTitle: targetTitle,
        refUrl: targetRefUrl,
        deletionReason: reason,
        subReason,
        customNote
      },
      color: reason === 'forwarded_to_parser' ? "amber" : "slate",
      timestamp: new Date(),
      date_str: new Date().toISOString().split('T')[0]
    });

    return NextResponse.json({ 
      success: true, 
      message: "Job soft-deleted successfully", 
      modifiedCount: updateResult.modifiedCount,
      jobId: jobToDelete._id
    });
  } catch (error: any) {
    console.error("Error soft-deleting job:", error);
    return NextResponse.json({ error: error.message || "Failed to soft-delete job" }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  try {
    // Job data is per user: without a valid session return 401 (the client refreshes and retries)
    const { user: authUser, errorResponse: authError } = await requireAuth(request);
    if (authError) return authError;
    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');
    const refUrl = searchParams.get('refUrl');
    const action = searchParams.get('action') || 'restore';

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

    const jobToRestore = await db.collection('jobs').findOne(query);
    if (!jobToRestore) {
      return NextResponse.json({ error: "Job not found or unauthorized" }, { status: 404 });
    }

    if (action === 'restore') {
      await db.collection('jobs').updateOne(
        { _id: jobToRestore._id },
        {
          $set: {
            isDeleted: false,
            restoredAt: new Date(),
            updated_at: new Date()
          },
          $unset: {
            deletionReason: "",
            subReason: "",
            customFeedbackNote: ""
          }
        }
      );

      // Sync restore to frontend_jobs.json if exists
      const jobsPath = path.join(process.cwd(), '..', 'frontend_jobs.json');
      if (fs.existsSync(jobsPath)) {
        try {
          const fileContent = fs.readFileSync(jobsPath, 'utf8');
          const jobs = JSON.parse(fileContent);
          const updatedJobs = jobs.map((j: any) => {
            const jRef = j.ReferenceURL || j.url || "";
            if ((jobToRestore.ReferenceURL && jRef === jobToRestore.ReferenceURL) || (j.Title === jobToRestore.Title && j.Company === jobToRestore.Company)) {
              const clone = { ...j, isDeleted: false };
              delete clone.deletionReason;
              delete clone.subReason;
              delete clone.customFeedbackNote;
              return clone;
            }
            return j;
          });
          fs.writeFileSync(jobsPath, JSON.stringify(updatedJobs, null, 2), 'utf8');
        } catch (_) {}
      }

      // Log into activity_logs
      await db.collection('activity_logs').insertOne({
        userId: authUser ? new ObjectId(authUser.userId) : jobToRestore.userId,
        type: "JOB_RESTORED",
        title: `Job Restored: ${jobToRestore.Company || 'Company'}`,
        description: `Restored job posting '${jobToRestore.Title || 'Job'}' back to active feed.`,
        metadata: {
          company: jobToRestore.Company,
          jobTitle: jobToRestore.Title,
          refUrl: jobToRestore.ReferenceURL
        },
        color: "emerald",
        timestamp: new Date(),
        date_str: new Date().toISOString().split('T')[0]
      });

      return NextResponse.json({
        success: true,
        message: "Job restored successfully",
        jobId: jobToRestore._id
      });
    }

    return NextResponse.json({ error: "Unknown action" }, { status: 400 });
  } catch (error: any) {
    console.error("Error updating job:", error);
    return NextResponse.json({ error: error.message || "Failed to update job" }, { status: 500 });
  }
}
