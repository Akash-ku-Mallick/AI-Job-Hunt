import fs from 'fs';
import path from 'path';
import { requireAuth, unauthorizedResponse } from '@/app/lib/auth';
import { NextResponse } from 'next/server';
import { getDb } from '@/app/lib/db';
import { isPidAlive, readWorkerState, spawnDetached } from '@/app/lib/automation';
import { projectRoot } from '@/app/lib/python';

/**
 * Start the long-running automation worker on this PC (same as scripts\start_automation_worker.bat, without a
 * console window; it logs to logs/automation_worker.log). Refused while a heartbeat is fresh or the worker lock
 * is held by a live process.
 */
export async function POST(request: Request) {
  const authCheck = await requireAuth(request);
  if (authCheck.errorResponse || !authCheck.user) return authCheck.errorResponse ?? unauthorizedResponse();

  try {
    const db = await getDb();
    if (!db) return NextResponse.json({ error: 'Database not connected' }, { status: 503 });

    const { online } = await readWorkerState(db);
    let lockPid = '';
    try {
      lockPid = fs.readFileSync(path.join(projectRoot, '.automation_worker.lock'), 'utf8').trim();
    } catch {
      // no lock file: no worker process
    }
    if (online || (lockPid && isPidAlive(lockPid))) {
      return NextResponse.json({ error: 'The worker is already running' }, { status: 409 });
    }

    const pid = await spawnDetached(['automation_worker.py']);
    return NextResponse.json({
      success: true,
      pid,
      message: 'Worker started. It shows as online within a few seconds.',
    });
  } catch (error) {
    console.error('Error starting the automation worker:', error);
    return NextResponse.json({ error: 'Could not start the worker' }, { status: 500 });
  }
}
