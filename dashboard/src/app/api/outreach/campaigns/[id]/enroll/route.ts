import { NextResponse } from 'next/server';
import { ObjectId } from 'mongodb';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { requireAuth, unauthorizedResponse } from '@/app/lib/auth';
import { getDb } from '@/app/lib/db';
import { runPythonJson } from '@/app/lib/python';
import { MAX_SELECT_ALL, buildProspectQuery, campaignForUser, type ProspectFilters } from '@/app/lib/outreach';

export const dynamic = 'force-dynamic';

/**
 * Adds prospects to a campaign. Body: { contactIds: string[] } for a hand-picked selection, or
 * { filter: ProspectFilters, excludeIds?: string[] } for "everything matching this filter" (resolved here with
 * the same query the table uses, capped at MAX_SELECT_ALL). The enrollment rules (verified email, do-not-contact
 * list, one active campaign per contact) live in Python: campaigns.engine.enroll.
 */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAuth(request);
  if (auth.errorResponse || !auth.user) return auth.errorResponse ?? unauthorizedResponse();
  let tmp = '';
  try {
    const { id } = await params;
    const db = await getDb();
    if (!db) return NextResponse.json({ error: 'Database unavailable' }, { status: 503 });
    const userId = new ObjectId(auth.user.userId);
    const campaign = await campaignForUser(db, userId, id);
    if (!campaign) return NextResponse.json({ error: 'Campaign not found' }, { status: 404 });
    if (['archived', 'completed'].includes(campaign.status)) {
      return NextResponse.json({ error: `Campaign is ${campaign.status}` }, { status: 409 });
    }
    const body = await request.json().catch(() => ({}));
    let ids: string[] = [];
    let capped = false;
    if (Array.isArray(body.contactIds)) {
      ids = body.contactIds.filter((x: unknown) => typeof x === 'string' && ObjectId.isValid(x)).slice(0, MAX_SELECT_ALL);
    } else if (body.filter && typeof body.filter === 'object') {
      const exclude = new Set<string>((body.excludeIds || []).map(String));
      const query = await buildProspectQuery(db, userId, body.filter as ProspectFilters);
      const docs = await db.collection('hr_contacts').find(query, { projection: { _id: 1 } })
        .sort({ updated_at: -1, _id: -1 }).limit(MAX_SELECT_ALL + exclude.size + 1).toArray();
      ids = docs.map((d) => String(d._id)).filter((x) => !exclude.has(x));
      capped = ids.length > MAX_SELECT_ALL;
      ids = ids.slice(0, MAX_SELECT_ALL);
    }
    if (!ids.length) return NextResponse.json({ error: 'No prospects selected' }, { status: 400 });

    tmp = path.join(os.tmpdir(), `enroll_${campaign._id}_${Date.now()}.json`);
    fs.writeFileSync(tmp, JSON.stringify(ids));
    const res = await runPythonJson<{ success: boolean; enrolled?: number; skipped?: { contactId: string; reason: string }[]; error?: string }>(
      ['-m', 'campaigns.cli', 'enroll', '--user-id', auth.user.userId, '--campaign-id', String(campaign._id), '--ids-file', tmp],
      5 * 60_000);
    if (!res.success) return NextResponse.json({ error: res.error || 'Enrollment failed' }, { status: 400 });
    const reasons: Record<string, number> = {};
    for (const s of res.skipped || []) reasons[s.reason] = (reasons[s.reason] || 0) + 1;
    return NextResponse.json({ enrolled: res.enrolled || 0, skipped: (res.skipped || []).length, skippedReasons: reasons,
      requested: ids.length, capped });
  } catch (error: any) {
    console.error('enroll failed:', error);
    return NextResponse.json({ error: error?.message || 'Enrollment failed' }, { status: 500 });
  } finally {
    if (tmp) fs.promises.unlink(tmp).catch(() => {});
  }
}
