import { NextResponse } from 'next/server';
import { requireAuth, unauthorizedResponse } from '@/app/lib/auth';
import { getDb } from '@/app/lib/db';
import { oid, ser } from '@/app/lib/outreach';
import { runPythonJson } from '@/app/lib/python';

export const dynamic = 'force-dynamic';

/** Updates inline AI outreach columns (`aiHook`, `intentTemperature`, `icpScore`) or re-enriches a single prospect. */
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAuth(request);
  if (auth.errorResponse || !auth.user) return auth.errorResponse ?? unauthorizedResponse();

  try {
    const { id } = await params;
    const contactId = oid(id);
    if (!contactId) {
      return NextResponse.json({ error: 'Invalid prospect ID' }, { status: 400 });
    }

    const db = await getDb();
    if (!db) {
      return NextResponse.json({ error: 'Database unavailable' }, { status: 503 });
    }

    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;

    if (body.action === 're_enrich') {
      const res = await runPythonJson<{
        success?: boolean;
        error?: string;
        emailLabel?: string;
        intentTemperature?: string;
        icpScore?: number;
        aiHook?: string;
      }>(
        ['-m', 'campaigns.prospect_scraper', 'enrich-one', '--user-id', auth.user.userId, '--contact-id', contactId.toHexString()],
        60_000
      );
      if (!res?.success) {
        return NextResponse.json({ error: String(res?.error || 'Re-enrichment failed') }, { status: 500 });
      }
      return NextResponse.json(ser(res));
    }

    const setFields: Record<string, unknown> = { updated_at: new Date(), signalUpdatedAt: new Date() };
    if (typeof body.aiHook === 'string') {
      setFields.aiHook = body.aiHook.trim().slice(0, 400);
      setFields.aiHookEdited = true;
    }
    if (body.intentTemperature === 'hot' || body.intentTemperature === 'medium' || body.intentTemperature === 'cold') {
      setFields.intentTemperature = body.intentTemperature;
    }
    if (typeof body.icpScore === 'number' && Number.isFinite(body.icpScore)) {
      setFields.icpScore = Math.max(0, Math.min(100, Math.round(body.icpScore)));
    }

    const updated = await db.collection('hr_contacts').findOneAndUpdate(
      { _id: contactId },
      { $set: setFields },
      { returnDocument: 'after', projection: { aiHook: 1, aiHookEdited: 1, intentTemperature: 1, icpScore: 1 } }
    );
    if (!updated) {
      return NextResponse.json({ error: 'Prospect not found' }, { status: 404 });
    }

    return NextResponse.json(ser({ success: true, prospect: updated }));
  } catch (error) {
    console.error('prospect PATCH failed:', error);
    return NextResponse.json({ error: 'Failed to update prospect' }, { status: 500 });
  }
}
