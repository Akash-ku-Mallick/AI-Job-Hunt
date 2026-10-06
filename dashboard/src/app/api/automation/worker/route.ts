import fs from 'fs';
import path from 'path';
import { requireAuth, unauthorizedResponse } from '@/app/lib/auth';
import { NextResponse } from 'next/server';
import { getDb } from '@/app/lib/db';
import { ObjectId } from 'mongodb';
import {
  ACTIVE_RUN_STATUSES,
  isPidAlive,
  killProcessTree,
  readWorkerLockPid,
  readWorkerState,
  spawnDetached,
} from '@/app/lib/automation';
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

const STOP_WAIT_MS = 75_000;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Stop the worker: queues a `stop` command (the worker cancels the active run, lets its current step finish, then
 * exits gracefully) and waits up to ~75 s for its process to go. If it is still alive then, its recorded process
 * tree (pid from .automation_worker.lock / the heartbeat) is killed and the user's still-active runs are marked
 * cancelled. Nothing but that recorded worker pid is ever killed.
 */
export async function DELETE(request: Request) {
  const authCheck = await requireAuth(request);
  if (authCheck.errorResponse || !authCheck.user) return authCheck.errorResponse ?? unauthorizedResponse();

  try {
    const db = await getDb();
    if (!db) return NextResponse.json({ error: 'Database not connected' }, { status: 503 });

    const state = await readWorkerState(db);
    const lockPid = readWorkerLockPid();
    // The heartbeat pid only counts while the heartbeat is fresh (an old one may belong to a reused pid).
    const pids = Array.from(new Set([lockPid, state.online ? state.pid : null].filter((p): p is number => !!p)));
    const alive = () => pids.filter((p) => isPidAlive(p));
    if (!state.online && alive().length === 0) {
      return NextResponse.json({ success: true, stopped: false, message: 'Worker is not running' });
    }

    const userId = new ObjectId(authCheck.user.userId);
    const now = new Date();
    const commands = db.collection('automation_commands');
    const runs = db.collection('automation_runs');
    await commands.updateMany(
      { userId, command: 'stop', consumedAt: null },
      { $set: { consumedAt: now, result: 'superseded by a newer stop' } }
    );
    const inserted = await commands.insertOne({
      userId,
      command: 'stop',
      source: 'dashboard',
      createdAt: now,
      consumedAt: null,
    });
    await runs.updateMany({ userId, status: { $in: ACTIVE_RUN_STATUSES } }, { $set: { cancelRequested: true } });

    const deadline = Date.now() + STOP_WAIT_MS;
    while (Date.now() < deadline && alive().length > 0) await sleep(1000);

    if (alive().length === 0) {
      return NextResponse.json({ success: true, stopped: true, forced: false, message: 'Worker stopped' });
    }

    // Did not exit in time: kill the recorded worker tree, then close what it left behind.
    for (const pid of alive()) await killProcessTree(pid);
    await sleep(500);
    const end = new Date();
    await commands.updateOne(
      { _id: inserted.insertedId, consumedAt: null },
      { $set: { consumedAt: end, result: 'worker force-stopped' } } // a restarted worker must not obey it
    );
    await runs.updateMany(
      { userId, status: { $in: ACTIVE_RUN_STATUSES } },
      {
        $set: {
          status: 'cancelled',
          phase: 'done',
          phaseDetail: 'Cancelled: stopped by user (worker was force-stopped)',
          finishedAt: end,
          updatedAt: end,
        },
      }
    );
    await db
      .collection<{ _id: string }>('automation_heartbeat')
      .updateOne({ _id: 'worker' }, { $set: { updatedAt: new Date(0), stopped: true, running: false } });
    if (alive().length > 0) {
      return NextResponse.json(
        { success: false, stopped: false, forced: true, message: 'The worker did not exit even after it was force-killed' },
        { status: 500 }
      );
    }
    return NextResponse.json({
      success: true,
      stopped: true,
      forced: true,
      message: 'Worker did not stop in time and was force-stopped',
    });
  } catch (error) {
    console.error('Error stopping the automation worker:', error);
    return NextResponse.json({ error: 'Could not stop the worker' }, { status: 500 });
  }
}
