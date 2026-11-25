import { NextResponse } from 'next/server';
import { getDb } from '@/app/lib/db';
import { ObjectId } from 'mongodb';
import { requireAuth } from '@/app/lib/auth';
import { CLEAN_SOURCE_EXPR } from '@/lib/analytics/aggregations';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const { user: authUser, errorResponse: authError } = await requireAuth(request);
    if (authError || !authUser) {
      return authError || NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const db = await getDb();
    if (!db) {
      return NextResponse.json({ error: 'Database connection failed' }, { status: 500 });
    }

    const userId = new ObjectId(authUser.userId);
    const { searchParams } = new URL(request.url);

    const sourceFilter = searchParams.get('source') || 'all';
    const searchFilter = searchParams.get('search') || '';
    const hasEmailFilter = searchParams.get('hasEmail'); // 'true', 'false', or null
    const sortField = searchParams.get('sort') || 'score'; // 'score' or 'date'
    const page = Math.max(1, parseInt(searchParams.get('page') || '1', 10));
    const limit = Math.min(100, Math.max(10, parseInt(searchParams.get('limit') || '50', 10)));

    // Match conditions for untouched qualified leads:
    // 1. User owned
    // 2. Not deleted
    // 3. Qualified (Score >= 70)
    // 4. Outreach NOT sent yet
    const baseMatch: any = {
      userId,
      isDeleted: { $ne: true },
      Score: { $gte: 70 },
      Status: { $not: /outreach sent/i },
      $or: [
        { sent_emails: { $exists: false } },
        { sent_emails: { $size: 0 } },
      ],
    };

    if (searchFilter) {
      baseMatch.$and = [
        {
          $or: [
            { Title: { $regex: searchFilter, $options: 'i' } },
            { Company: { $regex: searchFilter, $options: 'i' } },
          ],
        },
      ];
    }

    // Pipeline to extract cleanSource and normalized_company
    const pipeline: any[] = [
      { $match: baseMatch },
      {
        $project: {
          _id: 1,
          Title: 1,
          Company: 1,
          normalized_company: {
            $toLower: {
              $trim: {
                input: { $ifNull: ['$normalized_company', { $ifNull: ['$Company', ''] }] },
              },
            },
          },
          Score: { $ifNull: ['$Score', 0] },
          cleanSource: CLEAN_SOURCE_EXPR,
          Location: { $ifNull: ['$Location', 'Remote'] },
          ReferenceURL: { $ifNull: ['$ReferenceURL', '$url'] },
          Status: { $ifNull: ['$Status', 'Filtered'] },
          createdAt: { $ifNull: ['$createdAt', '$updated_at'] },
        },
      },
    ];

    if (sourceFilter && sourceFilter !== 'all') {
      pipeline.push({ $match: { cleanSource: sourceFilter.toLowerCase() } });
    }

    const sortStage: any = {};
    if (sortField === 'date') {
      sortStage.createdAt = -1;
      sortStage.Score = -1;
    } else {
      sortStage.Score = -1;
      sortStage.createdAt = -1;
    }
    pipeline.push({ $sort: sortStage });

    // Execute aggregation
    const rawJobs = await db.collection('jobs').aggregate(pipeline).toArray();
    const totalMatching = rawJobs.length;

    // Collect company names to batch lookup HR contacts
    const normalizedCompanies = Array.from(
      new Set(rawJobs.map((j) => j.normalized_company).filter(Boolean))
    );

    const hrContacts = await db
      .collection('hr_contacts')
      .find({
        userId,
        $or: [
          { normalized_company: { $in: normalizedCompanies } },
          { company_name: { $in: rawJobs.map((j) => j.Company).filter(Boolean) } },
        ],
      })
      .toArray();

    // Map contacts by normalized company
    const contactMap = new Map<string, any[]>();
    for (const c of hrContacts) {
      const email = c.proEmail || c.linkedinEmail || c.email || '';
      if (!email) continue;

      const norm = (c.normalized_company || c.company_name || '').toLowerCase().trim();
      if (!norm) continue;

      if (!contactMap.has(norm)) {
        contactMap.set(norm, []);
      }
      contactMap.get(norm)!.push({
        id: c._id.toString(),
        name: c.name || c.full_name || 'Recruiter / Talent Partner',
        title: c.title || c.designation || 'Talent Acquisition',
        email,
        isVerified: !!(c.verified || c.email_status === 'verified' || c.proEmailStatus === 'verified'),
      });
    }

    // Merge contacts into jobs
    let enrichedJobs = rawJobs.map((job) => {
      const norm = job.normalized_company || '';
      const matchedContacts = contactMap.get(norm) || [];
      const hasReadyEmail = matchedContacts.length > 0;

      return {
        id: job._id.toString(),
        title: job.Title || 'Untitled Opportunity',
        company: job.Company || 'Unknown Employer',
        normalizedCompany: norm,
        source: job.cleanSource || 'other',
        score: job.Score || 0,
        location: job.Location,
        referenceUrl: job.ReferenceURL,
        status: job.Status,
        createdAt: job.createdAt ? new Date(job.createdAt).toISOString() : new Date().toISOString(),
        contacts: matchedContacts,
        hasReadyEmail,
      };
    });

    // Apply hasEmail filter if requested
    if (hasEmailFilter === 'true') {
      enrichedJobs = enrichedJobs.filter((j) => j.hasReadyEmail);
    } else if (hasEmailFilter === 'false') {
      enrichedJobs = enrichedJobs.filter((j) => !j.hasReadyEmail);
    }

    const totalCount = enrichedJobs.length;
    const startIndex = (page - 1) * limit;
    const paginatedJobs = enrichedJobs.slice(startIndex, startIndex + limit);

    // Summary stats for the queue
    const withDirectEmailCount = enrichedJobs.filter((j) => j.hasReadyEmail).length;
    const needsContactCount = totalCount - withDirectEmailCount;

    return NextResponse.json({
      success: true,
      data: {
        total: totalCount,
        page,
        limit,
        totalPages: Math.ceil(totalCount / limit) || 1,
        stats: {
          totalUntouched: totalCount,
          withDirectEmail: withDirectEmailCount,
          needsContact: needsContactCount,
        },
        jobs: paginatedJobs,
      },
    });
  } catch (error: any) {
    console.error('Error in /api/analytics/queue GET:', error);
    return NextResponse.json(
      { success: false, error: error.message || 'Failed to fetch qualified queue' },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const { user: authUser, errorResponse: authError } = await requireAuth(request);
    if (authError || !authUser) {
      return authError || NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const db = await getDb();
    if (!db) {
      return NextResponse.json({ error: 'Database connection failed' }, { status: 500 });
    }

    const userId = new ObjectId(authUser.userId);
    const body = await request.json();
    const { action, jobIds, jobId, reason, recipientEmail } = body;

    if (action === 'mark_outreach') {
      const ids: string[] = Array.isArray(jobIds) ? jobIds : (jobId ? [jobId] : []);
      if (ids.length === 0) {
        return NextResponse.json({ error: 'No job IDs provided' }, { status: 400 });
      }

      const objectIds = ids.map((id) => new ObjectId(id));
      const now = new Date();

      const updateResult = await db.collection('jobs').updateMany(
        { _id: { $in: objectIds }, userId },
        {
          $set: {
            Status: 'Outreach Sent',
            updated_at: now,
          },
          $push: {
            sent_emails: {
              to: recipientEmail || 'recruiter@company.com',
              sent_at: now,
              status: 'sent',
            } as any,
          },
        }
      );

      // Log in activity_logs
      const logEntries = ids.map((id) => ({
        userId,
        type: 'email_sent',
        jobId: new ObjectId(id),
        date_str: now.toISOString().slice(0, 10),
        timestamp: now,
        createdAt: now,
        details: { action: 'manual_outreach_dispatched', recipient: recipientEmail },
      }));

      await db.collection('activity_logs').insertMany(logEntries);

      return NextResponse.json({
        success: true,
        message: `Successfully marked ${updateResult.modifiedCount} job(s) as Outreach Sent.`,
        modifiedCount: updateResult.modifiedCount,
      });
    }

    if (action === 'dismiss') {
      if (!jobId) {
        return NextResponse.json({ error: 'jobId is required for dismiss' }, { status: 400 });
      }

      const now = new Date();
      await db.collection('jobs').updateOne(
        { _id: new ObjectId(jobId), userId },
        {
          $set: {
            isDeleted: true,
            deletionReason: reason || 'manual_reject',
            subReason: 'candidate_dismissed_from_queue',
            updated_at: now,
          },
        }
      );

      await db.collection('activity_logs').insertOne({
        userId,
        type: 'job_rejected',
        jobId: new ObjectId(jobId),
        date_str: now.toISOString().slice(0, 10),
        timestamp: now,
        createdAt: now,
        details: { reason: reason || 'manual_reject', source: 'queue_dismiss' },
      });

      return NextResponse.json({
        success: true,
        message: 'Job dismissed from queue.',
      });
    }

    return NextResponse.json({ error: 'Invalid action' }, { status: 400 });
  } catch (error: any) {
    console.error('Error in /api/analytics/queue POST:', error);
    return NextResponse.json(
      { success: false, error: error.message || 'Failed to process queue action' },
      { status: 500 }
    );
  }
}
