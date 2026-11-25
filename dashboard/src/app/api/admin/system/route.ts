import { NextResponse } from 'next/server';
import { getDb } from '@/app/lib/db';
import { requireAdmin } from '@/app/lib/auth';
import { getAdminSystem } from '@/lib/admin/aggregations';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const { errorResponse } = await requireAdmin(request, 'system:read');
  if (errorResponse) return errorResponse;

  try {
    const db = await getDb();
    if (!db) return NextResponse.json({ error: 'Database unavailable' }, { status: 503 });
    const data = await getAdminSystem(db);
    return NextResponse.json({ success: true, data });
  } catch (err: any) {
    console.error('Admin system error:', err);
    return NextResponse.json({ error: err?.message || 'Failed to load system status' }, { status: 500 });
  }
}
