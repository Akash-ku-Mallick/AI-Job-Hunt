import { NextResponse } from 'next/server';
import { ObjectId } from 'mongodb';
import { requireAuth, unauthorizedResponse } from '@/app/lib/auth';
import { runPythonJson } from '@/app/lib/python';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const auth = await requireAuth(request);
  if (auth.errorResponse || !auth.user) return auth.errorResponse ?? unauthorizedResponse();
  if (!ObjectId.isValid(auth.user.userId)) return unauthorizedResponse();

  try {
    const data = await runPythonJson<Record<string, unknown>>(
      ['-m', 'reporting.cli_test', '--user-id', auth.user.userId],
      30_000
    );
    return NextResponse.json({ success: true, ...data });
  } catch (err) {
    console.error('Notification test failed:', err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Test notification failed' },
      { status: 500 }
    );
  }
}
