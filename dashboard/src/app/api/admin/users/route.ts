import { NextResponse } from 'next/server';
import { getDb } from '@/app/lib/db';
import { requireAdmin } from '@/app/lib/auth';
import { getAdminUsers } from '@/lib/admin/aggregations';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const { errorResponse } = await requireAdmin(request, 'users:read');
  if (errorResponse) return errorResponse;

  try {
    const db = await getDb();
    if (!db) return NextResponse.json({ error: 'Database unavailable' }, { status: 503 });
    const sp = new URL(request.url).searchParams;
    const data = await getAdminUsers(db, {
      page: parseInt(sp.get('page') || '1', 10) || 1,
      limit: parseInt(sp.get('limit') || '20', 10) || 20,
      search: sp.get('search') || '',
      role: sp.get('role') || 'all',
      status: sp.get('status') || 'all',
    });
    return NextResponse.json({ success: true, data });
  } catch (err: any) {
    console.error('Admin users error:', err);
    return NextResponse.json({ error: err?.message || 'Failed to fetch users' }, { status: 500 });
  }
}
