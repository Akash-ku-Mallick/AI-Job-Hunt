import { NextResponse } from 'next/server';
import { ObjectId } from 'mongodb';
import { getDb } from '@/app/lib/db';
import { getAuthUser, requireAuth } from '@/app/lib/auth';


// Honest email label: hr_finder's own label when stored, else derived from the recorded verification result.
function deriveEmailLabel(status?: string, isCatchAll?: boolean): string {
  if (status === 'deliverable' && !isCatchAll) return 'verified';
  if (status === 'catch_all' || isCatchAll) return 'unverifiable';
  if (status === 'undeliverable') return 'invalid';
  return 'untested';
}

let globalHrStatsCache: { totalProspects: number; enrichedCompanies: number; timestamp: number } | null = null;


export async function GET(request: Request) {
  const authCheck = await requireAuth(request);
  if (authCheck.errorResponse) return authCheck.errorResponse;

  try {
    const authUser = await getAuthUser(request);
    const { searchParams } = new URL(request.url);
    const search = searchParams.get('search') || '';
    const company = searchParams.get('company') || '';
    const page = Math.max(1, parseInt(searchParams.get('page') || '1', 10));
    const limit = Math.max(1, Math.min(200, parseInt(searchParams.get('limit') || '20', 10)));

    const db = await getDb();
    if (!db) {
      return NextResponse.json({
        contacts: [],
        dbConnected: false,
        pagination: { page: 1, limit, total: 0, totalPages: 1 },
        stats: { totalProspects: 0, enrichedCompanies: 0 }
      });
    }

    // Shared HR pool: Search across all contacts globally
    const query: any = {};

    if (company) {
      query.company_name = { $regex: company, $options: 'i' };
    }
    if (search) {
      query.$or = [
        { firstName: { $regex: search, $options: 'i' } },
        { lastName: { $regex: search, $options: 'i' } },
        { company_name: { $regex: search, $options: 'i' } },
        { job_title: { $regex: search, $options: 'i' } },
        { occupation: { $regex: search, $options: 'i' } },
        { proEmail: { $regex: search, $options: 'i' } },
        { linkedinEmail: { $regex: search, $options: 'i' } },
        { "emails.email": { $regex: search, $options: 'i' } }
      ];
    }

    // In-memory cached stats for global metrics
    const now = Date.now();
    let stats = globalHrStatsCache && (now - globalHrStatsCache.timestamp < 60000) 
      ? globalHrStatsCache 
      : null;

    const collection = db.collection('hr_contacts');
    const skip = (page - 1) * limit;

    // Parallelize filtered count and paginated find
    const [total, rawContacts, freshStats] = await Promise.all([
      collection.countDocuments(query),
      collection
        .find(query)
        .sort({ updated_at: -1, _id: -1 })
        .skip(skip)
        .limit(limit)
        .toArray(),
      // Only compute distinct/total if cache is stale or missing
      !stats
        ? Promise.all([
            collection.countDocuments({}),
            collection.distinct('company_name', { company_name: { $exists: true, $ne: '' } })
          ]).then(([totalProspects, distinctList]) => {
            const computed = {
              totalProspects,
              enrichedCompanies: distinctList.length,
              timestamp: Date.now()
            };
            globalHrStatsCache = computed;
            return computed;
          }).catch(() => ({ totalProspects: 0, enrichedCompanies: 0, timestamp: Date.now() }))
        : Promise.resolve(stats)
    ]);

    const finalStats = freshStats || stats || { totalProspects: total, enrichedCompanies: 0 };
    const totalPages = Math.ceil(total / limit) || 1;

    // Overlay user interactions if authenticated
    let userInteractionsMap: Record<string, any> = {};

    if (authUser && rawContacts.length > 0) {
      const contactIds = rawContacts.map((c) => c._id);
      const interactions = await db.collection('hr_user_interactions').find({
        userId: new ObjectId(authUser.userId),
        contactId: { $in: contactIds }
      }).toArray();

      for (const inter of interactions) {
        userInteractionsMap[inter.contactId.toString()] = inter;
      }
    }

    const contacts = rawContacts.map((c: any) => {
      const cIdStr = c._id.toString();
      const inter = userInteractionsMap[cIdStr];

      // Guarantee emails array structure
      let emails = Array.isArray(c.emails) ? [...c.emails] : [];
      if (emails.length === 0) {
        if (c.proEmail) {
          emails.push({
            email: c.proEmail,
            type: 'work',
            source: c.emailSource || (c.verificationStatus === 'deliverable' ? 'SMTP_VERIFIED' : 'SYSTEM_PREDICTED'),
            validationStatus: c.validationStatus || c.verificationStatus || undefined,
            emailConfidence: c.emailConfidence !== undefined ? c.emailConfidence : undefined,
            emailLabel: c.emailLabel || undefined,
            isCatchAll: !!c.isCatchAll,
            isPrimary: true,
            validVotes: c.feedbackMetrics?.validVotes || 0,
            bounceReports: c.feedbackMetrics?.bounceCount || 0,
            adminApproved: c.validationStatus === 'admin_approved'
          });
        }
        if (c.linkedinEmail && c.linkedinEmail !== c.proEmail) {
          emails.push({
            email: c.linkedinEmail,
            type: 'linkedin',
            source: 'SYSTEM_PREDICTED',
            validationStatus: undefined,
            emailConfidence: undefined,
            emailLabel: 'untested',
            isPrimary: !c.proEmail,
            validVotes: 0,
            bounceReports: 0
          });
        }
      }

      // Merge user-specific interaction data
      const emailSent = inter?.emailSent ? "Yes" : (inter ? "No" : (c.emailSent || "No"));
      const lastEmailSentDate = inter?.lastEmailSentDate || (inter ? "" : (c.lastEmailSentDate || ""));
      const myEmailFeedback = inter?.myEmailFeedback || {};

      emails = emails.map((e: any) => ({
        ...e,
        emailLabel: e.emailLabel || deriveEmailLabel(e.validationStatus, e.isCatchAll),
      }));

      return {
        ...c,
        emails,
        emailSent,
        lastEmailSentDate,
        myEmailFeedback,
        isSharedPool: true
      };
    });

    return NextResponse.json({
      contacts,
      dbConnected: true,
      pagination: {
        page,
        limit,
        total,
        totalPages
      },
      stats: {
        totalProspects: finalStats.totalProspects,
        enrichedCompanies: finalStats.enrichedCompanies
      }
    });

  } catch (error: any) {
    console.error("Error fetching HR contacts:", error);
    return NextResponse.json({ error: error.message || "Failed to fetch HR contacts" }, { status: 500 });
  }
}
