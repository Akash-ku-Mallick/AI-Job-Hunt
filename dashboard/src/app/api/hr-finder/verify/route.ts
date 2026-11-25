import { NextResponse } from 'next/server';
import { ObjectId } from 'mongodb';
import { requireAuth, unauthorizedResponse } from '@/app/lib/auth';
import { runPythonJson } from '@/app/lib/python';

export const dynamic = 'force-dynamic';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/** Verifalia budget for today: { configured, usedToday, dailyCap, available, reason, balance }. */
export async function GET(request: Request) {
  const auth = await requireAuth(request);
  if (auth.errorResponse || !auth.user) return auth.errorResponse ?? unauthorizedResponse();
  try {
    return NextResponse.json(await runPythonJson(['-m', 'hr_finder.cli', 'verifalia-status'], 30_000));
  } catch (error) {
    return NextResponse.json({ configured: false, available: false, reason: (error instanceof Error ? error.message : "") || 'status unavailable' });
  }
}

/**
 * { email, contactId?, jobRef?, force? } -> deliverability of one address (Verifalia, else our SMTP probe), recorded on
 * the contact (and the job's saved finder result when jobRef is given). A cached Verifalia answer (30 days) is free; `force` spends a credit to check again.
 */
export async function POST(request: Request) {
  const auth = await requireAuth(request);
  if (auth.errorResponse || !auth.user) return auth.errorResponse ?? unauthorizedResponse();
  const body = await request.json().catch(() => ({}));
  const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
  if (!EMAIL_RE.test(email)) return NextResponse.json({ error: 'A valid email is required.' }, { status: 400 });
  const args = ['-m', 'hr_finder.cli', 'check', '--email', email];
  if (typeof body?.contactId === 'string' && ObjectId.isValid(body.contactId)) args.push('--contact-id', body.contactId);
  if (body?.force === true) args.push('--force');
  if (typeof body?.jobRef === 'string' && body.jobRef.trim()) args.push('--job-ref', body.jobRef.trim(), '--user-id', auth.user.userId);
  try {
    const res = await runPythonJson<{ ok: boolean; error?: string }>(args, 100_000);
    if (!res.ok) return NextResponse.json({ error: res.error || 'Check failed.' }, { status: 502 });
    return NextResponse.json(res);
  } catch (error) {
    return NextResponse.json({ error: (error instanceof Error ? error.message : "") || 'Check failed.' }, { status: 502 });
  }
}
