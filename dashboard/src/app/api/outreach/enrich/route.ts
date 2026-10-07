import { NextResponse } from 'next/server';
import { ObjectId } from 'mongodb';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { requireAuth, unauthorizedResponse } from '@/app/lib/auth';
import { getDb } from '@/app/lib/db';
import { runPythonJson } from '@/app/lib/python';
import { buildProspectQuery, type ProspectFilters } from '@/app/lib/outreach';

export const dynamic = 'force-dynamic';

/**
 * { filter } estimates company size and industry for up to 40 companies in the current prospect filter that
 * have none yet (campaigns.enrich; cached per company, shared by all users).
 */
export async function POST(request: Request) {
  const auth = await requireAuth(request);
  if (auth.errorResponse || !auth.user) return auth.errorResponse ?? unauthorizedResponse();
  let tmp = '';
  try {
    const body = await request.json().catch(() => ({}));
    const db = await getDb();
    if (!db) return NextResponse.json({ error: 'Database unavailable' }, { status: 503 });
    const query = await buildProspectQuery(db, new ObjectId(auth.user.userId), (body.filter || {}) as ProspectFilters);
    const names = await db.collection('hr_contacts').distinct('company_name', {
      $and: [query, { company_name: { $nin: ['', null] } }, { companySize: { $exists: false } }],
    });
    if (!names.length) return NextResponse.json({ asked: 0, enriched: 0, cached: 0, message: 'Every company here is enriched' });
    tmp = path.join(os.tmpdir(), `enrich_${Date.now()}.json`);
    fs.writeFileSync(tmp, JSON.stringify(names.slice(0, 200)));
    const res = await runPythonJson<{ success: boolean; error?: string }>(['-m', 'campaigns.enrich', '--companies-file', tmp], 4 * 60_000);
    if (!res.success) return NextResponse.json({ error: res.error || 'Enrichment failed' }, { status: 502 });
    return NextResponse.json({ ...res, remaining: Math.max(0, names.length - 40) });
  } catch (error: any) {
    console.error('enrich failed:', error);
    return NextResponse.json({ error: error?.message || 'Enrichment failed' }, { status: 500 });
  } finally {
    if (tmp) fs.promises.unlink(tmp).catch(() => {});
  }
}
