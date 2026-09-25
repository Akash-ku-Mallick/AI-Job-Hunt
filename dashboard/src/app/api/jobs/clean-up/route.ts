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

export async function DELETE(request: Request) {
  try {
    // Job data is per user: without a valid session return 401 (the client refreshes and retries)
    const { user: authUser, errorResponse: authError } = await requireAuth(request);
    if (authError) return authError;
    let body: any = {};
    try {
      body = await request.json();
    } catch (_) {
      body = {};
    }

    const {
      dateRange = 'all', // 'all' | 'range'
      startDate = '',    // YYYY-MM-DD
      endDate = '',      // YYYY-MM-DD
      dateField = 'scraped', // 'scraped' | 'posted'
      deleteType = 'soft',   // 'soft' | 'permanent'
      permanentScope = 'active_only', // 'active_only' | 'all_including_archived'
      target = 'unprocessed' // 'unprocessed' | 'all'
    } = body;

    const db = await getDb();
    const isPermanent = deleteType === 'permanent';
    const isIncludeArchived = isPermanent && permanentScope === 'all_including_archived';

    // 1. In-memory fallback if MongoDB is not connected
    if (!db) {
      const jobsPath = path.join(process.cwd(), '..', 'frontend_jobs.json');
      let fileJobs: any[] = [];
      if (fs.existsSync(jobsPath)) {
        try {
          fileJobs = JSON.parse(fs.readFileSync(jobsPath, 'utf8'));
        } catch (e) {}
      }

      let affectedCount = 0;
      let remainingJobs: any[] = [];

      for (const job of fileJobs) {
        // Soft-delete status check
        if (!isIncludeArchived && job.isDeleted) {
          remainingJobs.push(job);
          continue;
        }

        // Unprocessed filter
        if (target === 'unprocessed') {
          if (job.autoApplied) {
            remainingJobs.push(job);
            continue;
          }
          if (job.sent_emails && Array.isArray(job.sent_emails) && job.sent_emails.length > 0) {
            remainingJobs.push(job);
            continue;
          }
          const st = (job.Status || '').toUpperCase();
          if (st.includes('AUTO-APPLIED') || st.includes('OUTREACH SENT') || st.includes('COMPLETED') || st.includes('APPLIED')) {
            remainingJobs.push(job);
            continue;
          }
        }

        // Date range filter
        if (dateRange === 'range' && (startDate || endDate)) {
          const rawDate = dateField === 'scraped'
            ? (job.created_at || job.updated_at || job.scraped_at)
            : (job.DatePosted || job.date_posted);
          const parsed = parseJobDate(rawDate);
          if (parsed) {
            const ymd = parsed.toISOString().split('T')[0];
            if (startDate && ymd < startDate) {
              remainingJobs.push(job);
              continue;
            }
            if (endDate && ymd > endDate) {
              remainingJobs.push(job);
              continue;
            }
          }
        }

        // Matches cleanup criteria
        affectedCount++;
        if (isPermanent) {
          // Exclude from remaining
          continue;
        } else {
          // Soft delete
          remainingJobs.push({
            ...job,
            isDeleted: true,
            deletedAt: new Date().toISOString(),
            deletionReason: 'data_cleanup',
            subReason: 'bulk_cleanup',
            updated_at: new Date().toISOString()
          });
        }
      }

      try {
        fs.writeFileSync(jobsPath, JSON.stringify(remainingJobs, null, 2), 'utf8');
      } catch (err) {
        console.error("Failed to write to frontend_jobs.json during cleanup:", err);
      }

      return NextResponse.json({
        success: true,
        message: isPermanent 
          ? `Permanently purged ${affectedCount} job(s) from local storage.`
          : `Soft-deleted ${affectedCount} job(s) in local storage.`,
        count: affectedCount,
        deleteType,
        source: 'file'
      });
    }

    // 2. Build MongoDB Query
    const query: any = {};

    if (authUser) {
      query.userId = new ObjectId(authUser.userId);
    }

    // Archive / Deleted state handling
    if (!isIncludeArchived) {
      query.isDeleted = { $ne: true };
    }

    // Target: unprocessed scraped data
    if (target === 'unprocessed') {
      query.autoApplied = { $ne: true };
      query.sent_emails = { $not: { $elemMatch: { $exists: true } } };
      query.$or = [
        { Status: { $regex: 'FILTERED|SCRAPED|PENDING|PROCESSING', $options: 'i' } },
        { Status: null },
        { Status: { $exists: false } },
        { Status: '' }
      ];
    }

    // Date range filter
    if (dateRange === 'range' && (startDate || endDate)) {
      if (dateField === 'scraped') {
        const dateCond: any = {};
        if (startDate) dateCond.$gte = new Date(`${startDate}T00:00:00.000Z`);
        if (endDate) dateCond.$lte = new Date(`${endDate}T23:59:59.999Z`);
        
        const dateQuery = {
          $or: [
            { created_at: dateCond },
            { updated_at: dateCond }
          ]
        };

        if (query.$or) {
          query.$and = [{ $or: query.$or }, dateQuery];
          delete query.$or;
        } else {
          query.$or = dateQuery.$or;
        }
      } else {
        // Posted date filter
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

    let affectedCount = 0;

    if (isPermanent) {
      // Hard delete from MongoDB
      const deleteResult = await db.collection('jobs').deleteMany(query);
      affectedCount = deleteResult.deletedCount || 0;
    } else {
      // Soft delete in MongoDB
      const updateResult = await db.collection('jobs').updateMany(query, {
        $set: {
          isDeleted: true,
          deletedAt: new Date(),
          deletionReason: 'data_cleanup',
          subReason: 'bulk_cleanup',
          customFeedbackNote: `Data cleanup performed on ${new Date().toISOString().split('T')[0]}`,
          updated_at: new Date()
        }
      });
      affectedCount = updateResult.modifiedCount || 0;
    }

    // 3. Sync to frontend_jobs.json if it exists
    const jobsPath = path.join(process.cwd(), '..', 'frontend_jobs.json');
    if (fs.existsSync(jobsPath)) {
      try {
        const fileContent = fs.readFileSync(jobsPath, 'utf8');
        const fileJobs = JSON.parse(fileContent);

        const updatedJobs = isPermanent
          ? fileJobs.filter((j: any) => {
              // Same condition check for hard removal
              if (!isIncludeArchived && j.isDeleted) return true;
              if (target === 'unprocessed') {
                if (j.autoApplied || (j.sent_emails && j.sent_emails.length > 0)) return true;
                const st = (j.Status || '').toUpperCase();
                if (st.includes('AUTO-APPLIED') || st.includes('OUTREACH SENT') || st.includes('COMPLETED') || st.includes('APPLIED')) return true;
              }
              if (dateRange === 'range' && (startDate || endDate)) {
                const rawDate = dateField === 'scraped'
                  ? (j.created_at || j.updated_at || j.scraped_at)
                  : (j.DatePosted || j.date_posted);
                const parsed = parseJobDate(rawDate);
                if (parsed) {
                  const ymd = parsed.toISOString().split('T')[0];
                  if (startDate && ymd < startDate) return true;
                  if (endDate && ymd > endDate) return true;
                }
              }
              return false; // Remove
            })
          : fileJobs.map((j: any) => {
              if (!isIncludeArchived && j.isDeleted) return j;
              if (target === 'unprocessed') {
                if (j.autoApplied || (j.sent_emails && j.sent_emails.length > 0)) return j;
                const st = (j.Status || '').toUpperCase();
                if (st.includes('AUTO-APPLIED') || st.includes('OUTREACH SENT') || st.includes('COMPLETED') || st.includes('APPLIED')) return j;
              }
              if (dateRange === 'range' && (startDate || endDate)) {
                const rawDate = dateField === 'scraped'
                  ? (j.created_at || j.updated_at || j.scraped_at)
                  : (j.DatePosted || j.date_posted);
                const parsed = parseJobDate(rawDate);
                if (parsed) {
                  const ymd = parsed.toISOString().split('T')[0];
                  if (startDate && ymd < startDate) return j;
                  if (endDate && ymd > endDate) return j;
                }
              }
              return {
                ...j,
                isDeleted: true,
                deletedAt: new Date().toISOString(),
                deletionReason: 'data_cleanup',
                subReason: 'bulk_cleanup',
                updated_at: new Date().toISOString()
              };
            });

        fs.writeFileSync(jobsPath, JSON.stringify(updatedJobs, null, 2), 'utf8');
      } catch (fileErr) {
        console.warn("Could not sync data cleanup to frontend_jobs.json:", fileErr);
      }
    }

    // 4. Record into activity_logs
    try {
      await db.collection('activity_logs').insertOne({
        userId: authUser ? new ObjectId(authUser.userId) : null,
        type: isPermanent ? "DATA_CLEANUP_PERMANENT" : "DATA_CLEANUP_SOFT",
        title: isPermanent ? "Permanent Data Cleanup" : "Soft Data Cleanup",
        description: isPermanent
          ? `Permanently purged ${affectedCount} job(s) from database (Scope: ${dateRange}, Target: ${target}).`
          : `Soft-deleted (archived) ${affectedCount} job(s) (Scope: ${dateRange}, Target: ${target}).`,
        metadata: {
          affectedCount,
          dateRange,
          startDate: startDate || null,
          endDate: endDate || null,
          dateField,
          deleteType,
          permanentScope: isPermanent ? permanentScope : null,
          target
        },
        color: isPermanent ? "rose" : "amber",
        timestamp: new Date(),
        date_str: new Date().toISOString().split('T')[0]
      });
    } catch (actErr) {
      console.warn("Failed to write to activity_logs:", actErr);
    }

    return NextResponse.json({
      success: true,
      message: isPermanent
        ? `Successfully purged ${affectedCount} job(s) permanently.`
        : `Successfully soft-deleted ${affectedCount} job(s).`,
      count: affectedCount,
      deleteType
    });
  } catch (error: any) {
    console.error("Error in jobs cleanup API:", error);
    return NextResponse.json(
      { error: error.message || "Failed to execute data cleanup" },
      { status: 500 }
    );
  }
}

// Support POST alias for the same endpoint
export async function POST(request: Request) {
  return DELETE(request);
}
