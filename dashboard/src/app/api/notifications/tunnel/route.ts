import { NextResponse } from 'next/server';
import { requireAuth, unauthorizedResponse } from '@/app/lib/auth';
import { runPythonJson } from '@/app/lib/python';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const auth = await requireAuth(request);
  if (auth.errorResponse || !auth.user) return auth.errorResponse ?? unauthorizedResponse();

  try {
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const action = body.action === 'stop' ? 'stop' : body.action === 'status' ? 'status' : 'start';
    const data = await runPythonJson<Record<string, unknown>>(
      ['-m', 'reporting.tunnel_host', action],
      25_000
    );
    return NextResponse.json({ success: true, ...data });
  } catch (err) {
    console.error('Tunnel control failed:', err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Tunnel action failed' },
      { status: 500 }
    );
  }
}
