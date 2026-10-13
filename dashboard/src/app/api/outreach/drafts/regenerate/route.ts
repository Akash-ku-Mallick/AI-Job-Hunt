import { NextResponse } from 'next/server';
import { requireAuth, unauthorizedResponse } from '@/app/lib/auth';
import { runPythonJson } from '@/app/lib/python';
import { oid } from '@/app/lib/outreach';

export const dynamic = 'force-dynamic';

/** { enrollmentId } rewrites the current step's draft · { threadId } rewrites the reply draft. */
export async function POST(request: Request) {
  const auth = await requireAuth(request);
  if (auth.errorResponse || !auth.user) return auth.errorResponse ?? unauthorizedResponse();
  try {
    const body = await request.json().catch(() => ({}));
    const args = oid(body.enrollmentId)
      ? ['regen-step', '--enrollment-id', String(body.enrollmentId)]
      : oid(body.threadId) ? ['regen-reply', '--thread-id', String(body.threadId)] : null;
    if (!args) return NextResponse.json({ error: 'enrollmentId or threadId is required' }, { status: 400 });
    const res = await runPythonJson<{ success: boolean; error?: string; draftId?: string; subject?: string; body?: string; source?: string }>(
      ['-m', 'campaigns.cli', ...args, '--user-id', auth.user.userId], 120_000);
    if (!res.success) return NextResponse.json({ error: res.error || 'Could not write a draft' }, { status: 400 });
    return NextResponse.json(res);
  } catch (error: any) {
    console.error('regenerate draft failed:', error);
    return NextResponse.json({ error: error?.message || 'Could not write a draft' }, { status: 500 });
  }
}
