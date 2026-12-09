import { NextResponse } from 'next/server';
import { ObjectId } from 'mongodb';
import { requireAuth, unauthorizedResponse } from '@/app/lib/auth';
import { getDb } from '@/app/lib/db';
import { C, bestEmail, buildProspectQuery, filtersFromParams, ser } from '@/app/lib/outreach';

export const dynamic = 'force-dynamic';

const PROJECTION = {
  firstName: 1, lastName: 1, company_name: 1, company_website: 1, job_title: 1, occupation: 1, location: 1,
  linkedinUrl: 1, prospectList: 1, emails: 1, proEmail: 1, linkedinEmail: 1, verificationStatus: 1, isCatchAll: 1,
  emailLabel: 1, companySize: 1, industry: 1, updated_at: 1,
  intentTemperature: 1, icpScore: 1, aiHook: 1, aiHookEdited: 1, intentSignals: 1, hiringBadge: 1, openJobsMatched: 1, sourceType: 1,
};

/**
 * Prospects for outreach: the shared hr_contacts pool, filtered server-side, with this user's own overlay
 * (contacted? in which campaign?). `facets=1` adds the filter dropdown values.
 */
export async function GET(request: Request) {
  const auth = await requireAuth(request);
  if (auth.errorResponse || !auth.user) return auth.errorResponse ?? unauthorizedResponse();
  try {
    const sp = new URL(request.url).searchParams;
    const page = Math.max(1, parseInt(sp.get('page') || '1', 10) || 1);
    const limit = Math.min(100, Math.max(5, parseInt(sp.get('limit') || '25', 10) || 25));
    const db = await getDb();
    if (!db) return NextResponse.json({ prospects: [], total: 0, page, limit, totalPages: 0, dbConnected: false });
    const userId = new ObjectId(auth.user.userId);
    const query = await buildProspectQuery(db, userId, filtersFromParams(sp));
    const coll = db.collection('hr_contacts');
    const [total, docs] = await Promise.all([
      coll.countDocuments(query),
      coll.find(query, { projection: PROJECTION }).sort({ updated_at: -1, _id: -1 }).skip((page - 1) * limit).limit(limit).toArray(),
    ]);
    const ids = docs.map((d) => d._id);
    const [interactions, enrollments] = await Promise.all([
      db.collection('hr_user_interactions').find({ userId, contactId: { $in: ids } },
        { projection: { contactId: 1, emailSent: 1, lastEmailSentDate: 1, emailReplied: 1, prospectStatus: 1 } }).toArray(),
      db.collection(C.enrollments).find({ userId, contactId: { $in: ids } },
        { projection: { contactId: 1, campaignId: 1, state: 1, active: 1, stepIndex: 1 } }).sort({ createdAt: -1 }).toArray(),
    ]);
    const campIds = [...new Set(enrollments.map((e) => String(e.campaignId)))].map((x) => new ObjectId(x));
    const camps = campIds.length
      ? await db.collection(C.campaigns).find({ _id: { $in: campIds } }, { projection: { name: 1 } }).toArray()
      : [];
    const campName = new Map(camps.map((c) => [String(c._id), c.name]));
    const inter = new Map(interactions.map((i) => [String(i.contactId), i]));
    const enr = new Map<string, any>();
    for (const e of enrollments) if (!enr.has(String(e.contactId))) enr.set(String(e.contactId), e);

    const prospects = docs.map((d) => {
      const best = bestEmail(d);
      const i = inter.get(String(d._id));
      const e = enr.get(String(d._id));
      return {
        id: String(d._id),
        name: [d.firstName, d.lastName].filter(Boolean).join(' ') || '(no name)',
        title: d.job_title || d.occupation || '',
        company: d.company_name || '',
        location: (d.location || '').replace(/\s{2,}/g, ', '),
        linkedinUrl: d.linkedinUrl || '',
        list: d.prospectList || '',
        companySize: d.companySize || null,
        industry: d.industry || null,
        email: best.email,
        emailLabel: best.label,
        intentTemperature: (['hot', 'medium', 'cold'].includes(d.intentTemperature) ? d.intentTemperature : null) as 'hot' | 'medium' | 'cold' | null,
        icpScore: typeof d.icpScore === 'number' ? d.icpScore : null,
        aiHook: typeof d.aiHook === 'string' ? d.aiHook : '',
        aiHookEdited: Boolean(d.aiHookEdited),
        hiringBadge: Boolean(d.hiringBadge),
        openJobsMatched: Array.isArray(d.openJobsMatched) ? d.openJobsMatched : [],
        sourceType: typeof d.sourceType === 'string' ? d.sourceType : null,
        intentSignals: Array.isArray(d.intentSignals)
          ? d.intentSignals.slice(0, 4).map((s: Record<string, unknown>) => ({
              kind: String(s.kind || ''),
              label: String(s.label || ''),
              evidence: s.evidence ? String(s.evidence) : '',
              url: s.url ? String(s.url) : '',
            }))
          : [],
        contacted: Boolean(i?.emailSent === true || i?.emailSent === 'Yes'),
        lastContactedAt: i?.lastEmailSentDate || null,
        replied: Boolean(i?.emailReplied),
        enrollment: e ? { campaignId: String(e.campaignId), campaignName: campName.get(String(e.campaignId)) || '',
          state: e.state, active: Boolean(e.active) } : null,
      };
    });

    let facets: any = undefined;
    if (sp.get('facets') === '1') {
      const [lists, sizes, industries] = await Promise.all([
        coll.distinct('prospectList'),
        coll.distinct('companySize'),
        coll.distinct('industry'),
      ]);
      facets = {
        lists: lists.filter(Boolean).sort(),
        companySizes: sizes.filter(Boolean),
        industries: industries.filter(Boolean).sort().slice(0, 100),
      };
    }
    return NextResponse.json(ser({ prospects, total, page, limit, totalPages: Math.ceil(total / limit), facets, dbConnected: true }));
  } catch (error) {
    console.error('outreach prospects failed:', error);
    return NextResponse.json({ error: 'Failed to load prospects' }, { status: 500 });
  }
}
