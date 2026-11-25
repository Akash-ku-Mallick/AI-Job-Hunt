import { NextResponse } from 'next/server';
import { ObjectId } from 'mongodb';
import { requireAuth, unauthorizedResponse } from '@/app/lib/auth';
import { runPythonJson } from '@/app/lib/python';

export const dynamic = 'force-dynamic';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const str = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

/**
 * { jobRef, email, name?, title?, linkedinUrl?, check? } adds a recruiter address by hand for one of the
 * user's jobs (hr_finder/manual.py): stored as a contact, ranked first in later lookups, checked unless
 * check === false, and saved as the job's finder result. -> { ok, result: FinderResult }
 */
export async function POST(request: Request) {
  const auth = await requireAuth(request);
  if (auth.errorResponse || !auth.user) return auth.errorResponse ?? unauthorizedResponse();
  if (!ObjectId.isValid(auth.user.userId)) return unauthorizedResponse();
  const body = await request.json().catch(() => ({}));
  const jobRef = str(body?.jobRef, 2000);
  const email = str(body?.email, 254).toLowerCase();
  if (!jobRef) return NextResponse.json({ error: 'jobRef is required.' }, { status: 400 });
  if (!EMAIL_RE.test(email)) return NextResponse.json({ error: 'Enter a valid email address.' }, { status: 400 });

  const args = ['-m', 'hr_finder.cli', 'add', '--job-ref', jobRef, '--user-id', auth.user.userId, '--email', email,
    '--name', str(body?.name, 120), '--title', str(body?.title, 120), '--linkedin', str(body?.linkedinUrl, 300)];
  if (body?.check === false) args.push('--no-check');
  try {
    const res = await runPythonJson<{ ok: boolean; error?: string; result?: unknown }>(args, 100_000);
    if (!res.ok) {
      return NextResponse.json({ error: res.error || 'Could not add the email.' }, { status: res.error === 'job not found' ? 404 : 400 });
    }
    return NextResponse.json(res);
  } catch (error) {
    return NextResponse.json({ error: (error instanceof Error ? error.message : '') || 'Could not add the email.' }, { status: 502 });
  }
}
