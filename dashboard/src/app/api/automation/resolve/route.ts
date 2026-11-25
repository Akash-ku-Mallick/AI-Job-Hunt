import { requireAuth, unauthorizedResponse } from '@/app/lib/auth';
import { NextResponse } from 'next/server';
import { ObjectId } from 'mongodb';
import { spawnDetached } from '@/app/lib/automation';

/**
 * Apply finished hr_finder recruiter searches to the user's queue without the long-running worker:
 * `automation_worker.py --resolve-only --user-id <id>` runs one resolve pass detached and exits. It follows every
 * auto-send rule (nothing is sent while automation is paused) and logs to logs/automation_worker.log.
 */
export async function POST(request: Request) {
  const authCheck = await requireAuth(request);
  if (authCheck.errorResponse || !authCheck.user) return authCheck.errorResponse ?? unauthorizedResponse();

  try {
    const userId = new ObjectId(authCheck.user.userId);
    const pid = await spawnDetached(['automation_worker.py', '--resolve-only', '--user-id', userId.toString()]);
    return NextResponse.json({ success: true, pid, message: 'Checking recruiter results…' });
  } catch (error) {
    console.error('Error starting the recruiter results check:', error);
    return NextResponse.json({ error: 'Could not start the check' }, { status: 500 });
  }
}
