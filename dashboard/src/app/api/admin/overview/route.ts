import { NextResponse } from 'next/server';
import { getDb } from '@/app/lib/db';
import { requireAdmin } from '@/app/lib/auth';
import { getAdminOverview } from '@/lib/admin/aggregations';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const { errorResponse } = await requireAdmin(request);
  if (errorResponse) return errorResponse;

  try {
    const db = await getDb();
    if (!db) return NextResponse.json({ error: 'Database unavailable' }, { status: 503 });
    const days = Math.min(365, Math.max(1, parseInt(new URL(request.url).searchParams.get('days') || '30', 10) || 30));
    const data = await getAdminOverview(db, days);
    return NextResponse.json({ success: true, data });
  } catch (err: any) {
    console.error('Admin overview error:', err);
    return NextResponse.json({ error: err?.message || 'Failed to load admin overview' }, { status: 500 });
  }
}
