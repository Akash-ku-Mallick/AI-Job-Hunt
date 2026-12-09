import { NextResponse } from 'next/server';
import { ObjectId } from 'mongodb';
import { requireAuth, unauthorizedResponse } from '@/app/lib/auth';
import { getDb } from '@/app/lib/db';
import { C, oid, ser } from '@/app/lib/outreach';
import { startProspectSourceRun } from '@/app/lib/prospectSources';

export const dynamic = 'force-dynamic';

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAuth(request);
  if (auth.errorResponse || !auth.user) return auth.errorResponse ?? unauthorizedResponse();

  try {
    const { id } = await params;
    const sourceId = oid(id);
    if (!sourceId) return NextResponse.json({ error: 'Invalid source ID' }, { status: 400 });

    const db = await getDb();
    if (!db) return NextResponse.json({ error: 'Database unavailable' }, { status: 503 });

    const userId = new ObjectId(auth.user.userId);
    const source = await db.collection(C.prospectSources).findOne({ _id: sourceId, userId });
    if (!source) return NextResponse.json({ error: 'Prospect source not found' }, { status: 404 });

    const launch = await startProspectSourceRun(db, userId, source);
    return NextResponse.json(
      ser({
        success: true,
        ...launch,
      }),
      { status: 202 }
    );
  } catch (error) {
    console.error('outreach source run failed:', error);
    return NextResponse.json({ success: false, error: 'Failed to launch LinkedIn prospect scraper' }, { status: 500 });
  }
}
