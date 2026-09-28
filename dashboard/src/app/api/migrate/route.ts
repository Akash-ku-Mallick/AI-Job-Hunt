import { NextResponse } from 'next/server';
import { runMigration } from '@/app/lib/migrate';
import { requireAuth } from '@/app/lib/auth';

// Migration mutates data, so it is POST-only (a GET would run on any link prefetch/visit).
export async function POST(request: Request) {
  const authCheck = await requireAuth(request);
  if (authCheck.errorResponse) return authCheck.errorResponse;

  try {
    const result = await runMigration();
    return NextResponse.json(result);
  } catch (error: any) {
    console.error('Migration failed:', error);
    return NextResponse.json({ error: 'Migration failed' }, { status: 500 });
  }
}
