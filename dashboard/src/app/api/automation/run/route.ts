import { requireAuth, unauthorizedResponse } from '@/app/lib/auth';
import { NextResponse } from 'next/server';
import { ObjectId } from 'mongodb';
import { getDb } from '@/app/lib/db';
import {
  ACTIVE_RUN_STATUSES,
  AUTOMATION_COMMANDS,
  COMMAND_TTL_MS,
  abandonStaleRuns,
  busyReason,
  findRunInProgress,
  readWorkerState,
  startOneOffRun,
  type AutomationCommand,
} from '@/app/lib/automation';

/**
 * Body: {command?: "run" | "pause" | "resume"} (default "run").
 * - run, worker online: queued as an automation_commands row; the worker polls them every ~10 s.
 * - run, worker offline: starts a one-off run on this PC right away (like the MCP tool run_automation).
 * - run while a run is active: nothing is queued ("A run is already in progress").
 * - pause: sets `paused`, and asks the active run to stop after its current step (cancelRequested).
 */
export async function POST(request: Request) {
  const authCheck = await requireAuth(request);
  if (authCheck.errorResponse || !authCheck.user) return authCheck.errorResponse ?? unauthorizedResponse();

  try {
    const body = await request.json().catch(() => ({}));
    const command: string = typeof body?.command === 'string' ? body.command : 'run';
    if (command === 'stop' || !(AUTOMATION_COMMANDS as readonly string[]).includes(command)) {
      return NextResponse.json({ error: 'command must be run, pause or resume' }, { status: 400 });
    }

    const db = await getDb();
    if (!db) return NextResponse.json({ error: 'Database not connected' }, { status: 503 });

    const userId = new ObjectId(authCheck.user.userId);
    const now = new Date();
    const commands = db.collection('automation_commands');
    const { online } = await readWorkerState(db);

    if (command === 'run') {
      await abandonStaleRuns(db, userId);
      if (await findRunInProgress(db, userId)) {
        return NextResponse.json({ success: true, queued: false, alreadyRunning: true, message: 'A run is already in progress' });
      }
      const fresh = { $gte: new Date(now.getTime() - COMMAND_TTL_MS) };

      if (!online) {
        const busy = busyReason();
        if (busy) return NextResponse.json({ error: busy }, { status: 409 });
        // A run request left from earlier must not fire a second run once the worker starts.
        await commands.updateMany(
          { userId, command: 'run', consumedAt: null },
          { $set: { consumedAt: now, result: 'superseded by a one-off run' } }
        );
        try {
          const { runId, pid } = await startOneOffRun(db, userId);
          return NextResponse.json({
            success: true,
            queued: false,
            started: true,
            mode: 'one-off',
            runId,
            pid,
            message: 'The worker is offline, so a one-off run was started on this PC',
          });
        } catch (err) {
          console.error('Error starting one-off automation run:', err);
          return NextResponse.json({ error: 'Could not start the run on this PC' }, { status: 500 });
        }
      }

      // Worker online: avoid piling up identical commands from repeated clicks.
      if (await commands.findOne({ userId, command, consumedAt: null, createdAt: fresh })) {
        return NextResponse.json({ success: true, queued: false, message: 'A run is already waiting for the worker' });
      }
    } else if (command === 'pause') {
      await db
        .collection('automation_runs')
        .updateMany({ userId, status: { $in: ACTIVE_RUN_STATUSES } }, { $set: { cancelRequested: true } });
    }

    if (command !== 'run') {
      // The worker expires unconsumed commands after 15 minutes, so older ones don't count as pending.
      const pending = await commands.findOne({
        userId,
        command,
        consumedAt: null,
        createdAt: { $gte: new Date(now.getTime() - COMMAND_TTL_MS) },
      });
      if (pending) {
        return NextResponse.json({ success: true, queued: false, message: `A ${command} command is already pending` });
      }
    }

    await commands.insertOne({
      userId,
      command: command as AutomationCommand,
      source: 'dashboard',
      createdAt: now,
      consumedAt: null,
    });

    // Reflect pause/resume immediately in the settings so the UI doesn't lag behind the worker.
    if (command === 'pause' || command === 'resume') {
      await db
        .collection('automation_settings')
        .updateOne({ userId }, { $set: { paused: command === 'pause', updatedAt: now }, $setOnInsert: { userId } }, { upsert: true });
    }

    return NextResponse.json({ success: true, queued: true, message: `${command} command queued` });
  } catch (error) {
    console.error('Error queueing automation command:', error);
    return NextResponse.json({ error: 'Failed to queue command' }, { status: 500 });
  }
}
