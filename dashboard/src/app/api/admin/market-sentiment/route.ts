import { NextResponse } from 'next/server';
import { getDb } from '@/app/lib/db';
import { requireAdmin } from '@/app/lib/auth';
import { logAdminAction } from '@/app/lib/adminAudit';
import { runPythonJson } from '@/app/lib/python';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const { errorResponse } = await requireAdmin(request, 'sentiment:read');
  if (errorResponse) return errorResponse;

  try {
    const sp = new URL(request.url).searchParams;
    const days = Math.min(365, Math.max(1, parseInt(sp.get('days') || '30', 10) || 30));

    const [liveRes, db] = await Promise.all([
      runPythonJson<{ snapshot?: unknown }>(['market_sentiment.py', '--days', String(days), '--json'], 60_000),
      getDb(),
    ]);

    let history: any[] = [];
    if (db) {
      const snaps = await db
        .collection('market_sentiment_snapshots')
        .find({}, { projection: { generatedAt: 1, periodDays: 1, indices: 1, aiDigest: 1 } })
        .sort({ generatedAt: -1 })
        .limit(12)
        .toArray();
      history = snaps.map((s: any) => ({ ...s, _id: String(s._id) }));
    }

    return NextResponse.json({
      success: true,
      snapshot: liveRes.snapshot,
      history,
    });
  } catch (err: any) {
    console.error('Admin market sentiment GET error:', err);
    return NextResponse.json({ error: err?.message || 'Failed to compute market sentiment' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const { user: actor, errorResponse } = await requireAdmin(request, 'sentiment:refresh');
  if (errorResponse || !actor) return errorResponse!;

  try {
    const body = await request.json().catch(() => ({}));
    const days = Math.min(365, Math.max(1, parseInt(String(body?.days || '30'), 10) || 30));

    const res = await runPythonJson<{ snapshotId?: string; snapshot?: unknown }>(
      ['market_sentiment.py', '--generate', '--days', String(days), '--json'],
      60_000
    );

    await logAdminAction({
      actorUserId: actor._id,
      actorEmail: actor.email,
      action: 'MARKET_SENTIMENT_SNAPSHOT_CREATED',
      details: { days, snapshotId: res.snapshotId },
      ipAddress: request.headers.get('x-forwarded-for') || 'Unknown',
      userAgent: request.headers.get('user-agent') || 'Unknown',
    });

    return NextResponse.json({ success: true, snapshotId: res.snapshotId, snapshot: res.snapshot });
  } catch (err: any) {
    console.error('Admin market sentiment POST error:', err);
    return NextResponse.json({ error: err?.message || 'Failed to generate snapshot' }, { status: 500 });
  }
}
