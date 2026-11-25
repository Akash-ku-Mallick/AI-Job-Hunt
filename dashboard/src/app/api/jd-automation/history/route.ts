import { requireAuth } from '@/app/lib/auth';
import { NextResponse } from 'next/server';
import { getDb } from '@/app/lib/db';
import { attachThreadsToJobs } from '@/app/lib/emailThreads';
import { ObjectId } from 'mongodb';
import fs from 'fs';
import path from 'path';

export async function GET(request: Request) {
  const authCheck = await requireAuth(request);
  if (authCheck.errorResponse) return authCheck.errorResponse;

  try {
    const { user: authUser } = authCheck;
    const { searchParams } = new URL(request.url);

    const page = Math.max(1, parseInt(searchParams.get('page') || '1', 10) || 1);
    const pageSize = Math.max(1, Math.min(100, parseInt(searchParams.get('pageSize') || searchParams.get('limit') || '12', 10) || 12));
    const search = (searchParams.get('search') || '').trim();
    const status = (searchParams.get('status') || 'ALL').toUpperCase();

    // Base user query for RLS
    const baseUserQuery: any = {};
    if (authUser?.userId) {
      baseUserQuery.userId = new ObjectId(authUser.userId);
    }

    const getStatusCondition = (st: string) => {
      switch (st) {
        case 'AUTO-APPLIED':
          return {
            $or: [
              { Status: { $regex: 'AUTO-APPLIED', $options: 'i' } },
              { autoApplied: true }
            ]
          };
        case 'SENT':
          return {
            $or: [
              { Status: { $regex: 'OUTREACH SENT', $options: 'i' } },
              { sent_emails: { $exists: true, $not: { $size: 0 } } },
              { outreach_history: { $exists: true, $not: { $size: 0 } } }
            ]
          };
        case 'FILTERED':
          return {
            $or: [
              { Status: { $regex: 'FILTERED|SCRAPED', $options: 'i' } }
            ]
          };
        case 'FAILED':
          return {
            $or: [
              { Status: { $regex: 'DELIVERY FAILED', $options: 'i' } },
              { deliveryStatus: { $in: ['silent_failed', 'undeliverable', 'policy_blocked', 'sender_blocked'] } },
              { 'recruiterFinder.delivery.status': 'failed' }
            ]
          };
        case 'REPLIED':
          return {
            $or: [
              { Status: { $regex: 'OFFER RECEIVED|INTERVIEW SCHEDULED|REJECTED', $options: 'i' } },
              { outreachOutcome: { $in: ['OFFER', 'INTERVIEW_INVITE', 'POSITIVE_REPLY', 'QUESTION', 'REJECTION'] } }
            ]
          };
        case 'PENDING':
          return {
            $and: [
              { Status: { $not: { $regex: 'OUTREACH SENT|AUTO-APPLIED', $options: 'i' } } },
              { autoApplied: { $ne: true } },
              {
                $or: [
                  { sent_emails: { $exists: false } },
                  { sent_emails: { $size: 0 } }
                ]
              },
              {
                $or: [
                  { outreach_history: { $exists: false } },
                  { outreach_history: { $size: 0 } }
                ]
              }
            ]
          };
        default:
          return null;
      }
    };

    let searchCondition: any = null;
    if (search) {
      const searchRegex = { $regex: search, $options: 'i' };
      searchCondition = {
        $or: [
          { Title: searchRegex },
          { title: searchRegex },
          { Company: searchRegex },
          { company: searchRegex },
          { Location: searchRegex },
          { location: searchRegex },
          { ContactEmail: searchRegex },
          { contactEmail: searchRegex }
        ]
      };
    }

    const queryParts: any[] = [{ ...baseUserQuery }];
    if (searchCondition) queryParts.push(searchCondition);

    const statusCond = getStatusCondition(status);
    if (statusCond) queryParts.push(statusCond);

    const finalQuery = queryParts.length > 1 ? { $and: queryParts } : queryParts[0] || {};

    let jobsList: any[] = [];
    let total = 0;
    let counts = {
      all: 0,
      autoApplied: 0,
      sent: 0,
      filtered: 0,
      pending: 0,
      failed: 0,
      replied: 0
    };

    // 1. Try fetching from MongoDB first
    let dbConnected = false;
    try {
      const db = await getDb();
      if (db) {
        dbConnected = true;
        const [
          matchedTotal,
          allCount,
          autoAppliedCount,
          sentCount,
          filteredCount,
          pendingCount,
          failedCount,
          repliedCount,
          jobs
        ] = await Promise.all([
          db.collection('jobs').countDocuments(finalQuery),
          db.collection('jobs').countDocuments(baseUserQuery),
          db.collection('jobs').countDocuments({ $and: [baseUserQuery, getStatusCondition('AUTO-APPLIED')!] }),
          db.collection('jobs').countDocuments({ $and: [baseUserQuery, getStatusCondition('SENT')!] }),
          db.collection('jobs').countDocuments({ $and: [baseUserQuery, getStatusCondition('FILTERED')!] }),
          db.collection('jobs').countDocuments({ $and: [baseUserQuery, getStatusCondition('PENDING')!] }),
          db.collection('jobs').countDocuments({ $and: [baseUserQuery, getStatusCondition('FAILED')!] }),
          db.collection('jobs').countDocuments({ $and: [baseUserQuery, getStatusCondition('REPLIED')!] }),
          db.collection('jobs')
            .find(finalQuery)
            .sort({ updated_at: -1, _id: -1 })
            .skip((page - 1) * pageSize)
            .limit(pageSize)
            .toArray()
        ]);

        total = matchedTotal;
        counts = {
          all: allCount,
          autoApplied: autoAppliedCount,
          sent: sentCount,
          filtered: filteredCount,
          pending: pendingCount,
          failed: failedCount,
          replied: repliedCount
        };
        jobsList = await attachThreadsToJobs(db, baseUserQuery.userId, jobs);
      }
    } catch (dbErr) {
      console.warn("MongoDB fetch for JD history failed:", dbErr);
    }

    // 2. Fallback to frontend_jobs.json if MongoDB is empty or failed
    if (!dbConnected || (total === 0 && counts.all === 0)) {
      const jobsFilePath = path.join(process.cwd(), '..', 'frontend_jobs.json');
      if (fs.existsSync(jobsFilePath)) {
        try {
          const raw = fs.readFileSync(jobsFilePath, 'utf-8');
          let parsed: any[] = JSON.parse(raw);
          if (Array.isArray(parsed)) {
            parsed = parsed.reverse();

            const checkMatches = (j: any, st: string, srch: string) => {
              const searchLower = srch.toLowerCase();
              const matchesSearch =
                !srch ||
                (j.Title && j.Title.toLowerCase().includes(searchLower)) ||
                (j.title && j.title.toLowerCase().includes(searchLower)) ||
                (j.Company && j.Company.toLowerCase().includes(searchLower)) ||
                (j.company && j.company.toLowerCase().includes(searchLower)) ||
                (j.Location && j.Location.toLowerCase().includes(searchLower)) ||
                (j.location && j.location.toLowerCase().includes(searchLower)) ||
                (j.ContactEmail && j.ContactEmail.toLowerCase().includes(searchLower)) ||
                (j.contactEmail && j.contactEmail.toLowerCase().includes(searchLower));

              const jStatus = (j.Status || j.status || "").toUpperCase();
              const isAutoApplied = jStatus.includes("AUTO-APPLIED") || !!j.autoApplied;
              const isOutreachSent =
                jStatus.includes("OUTREACH SENT") ||
                (j.sent_emails && j.sent_emails.length > 0) ||
                (j.outreach_history && j.outreach_history.length > 0);

              const matchesStatus =
                st === "ALL" ||
                (st === "AUTO-APPLIED" && isAutoApplied) ||
                (st === "SENT" && isOutreachSent) ||
                (st === "FILTERED" && (jStatus.includes("FILTERED") || jStatus.includes("SCRAPED"))) ||
                (st === "PENDING" && !isOutreachSent && !isAutoApplied);

              return matchesSearch && matchesStatus;
            };

            const allFiltered = parsed.filter(j => checkMatches(j, status, search));
            total = allFiltered.length;
            jobsList = allFiltered.slice((page - 1) * pageSize, page * pageSize);

            counts = {
              all: parsed.length,
              autoApplied: parsed.filter(j => checkMatches(j, "AUTO-APPLIED", "")).length,
              sent: parsed.filter(j => checkMatches(j, "SENT", "")).length,
              filtered: parsed.filter(j => checkMatches(j, "FILTERED", "")).length,
              pending: parsed.filter(j => checkMatches(j, "PENDING", "")).length,
              failed: 0,
              replied: 0
            };
          }
        } catch (fileErr) {
          console.error("Error reading frontend_jobs.json fallback:", fileErr);
        }
      }
    }

    const totalPages = Math.ceil(total / pageSize) || 1;

    return NextResponse.json({
      success: true,
      count: jobsList.length,
      total,
      page,
      pageSize,
      totalPages,
      counts,
      jobs: jobsList
    });
  } catch (error: any) {
    console.error("Error fetching JD history:", error);
    return NextResponse.json({ error: error.message || "Failed to fetch history" }, { status: 500 });
  }
}
