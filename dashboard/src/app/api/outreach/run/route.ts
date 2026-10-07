import { NextResponse } from 'next/server';
import { requireAuth, unauthorizedResponse } from '@/app/lib/auth';
import { runPythonJson } from '@/app/lib/python';

export const dynamic = 'force-dynamic';

/**
 * "Process now": one pass for this user (reconcile, read replies, send what is due). The automation worker does
 * the same every 30 s; this is for when it is not running or you don't want to wait. Caps and spacing still apply.
 */
export async function POST(request: Request) {
  const auth = await requireAuth(request);
  if (auth.errorResponse || !auth.user) return auth.errorResponse ?? unauthorizedResponse();
  try {
    const res = await runPythonJson(['-m', 'campaigns.cli', 'run-once', '--user-id', auth.user.userId], 5 * 60_000);
    return NextResponse.json(res);
  } catch (error: any) {
    console.error('outreach run failed:', error);
    return NextResponse.json({ success: false, error: error?.message || 'Run failed' }, { status: 500 });
  }
}
