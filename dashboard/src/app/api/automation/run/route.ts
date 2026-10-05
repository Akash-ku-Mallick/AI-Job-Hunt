import { requireAuth, unauthorizedResponse } from '@/app/lib/auth';
import { NextResponse } from 'next/server';
import { ObjectId } from 'mongodb';
import { getDb } from '@/app/lib/db';
import { AUTOMATION_COMMANDS, type AutomationCommand } from '@/app/lib/automation';

/**
 * Queue a command for the automation worker. The worker polls automation_commands every ~10 s
 * and sets consumedAt when it handles one. Body: {command?: "run" | "pause" | "resume"} (default "run").
 */
export async function POST(request: Request) {
  const authCheck = await requireAuth(request);
  if (authCheck.errorResponse || !authCheck.user) return authCheck.errorResponse ?? unauthorizedResponse();

  try {
    const body = await request.json().catch(() => ({}));
    const command: string = typeof body?.command === 'string' ? body.command : 'run';
    if (!(AUTOMATION_COMMANDS as readonly string[]).includes(command)) {
      return NextResponse.json({ error: 'command must be run, pause or resume' }, { status: 400 });
    }

    const db = await getDb();
    if (!db) return NextResponse.json({ error: 'Database not connected' }, { status: 503 });

    const userId = new ObjectId(authCheck.user.userId);
    const now = new Date();

    // Avoid piling up identical unconsumed commands from repeated clicks.
    const pending = await db
      .collection('automation_commands')
      // The worker expires unconsumed commands after 15 minutes, so older ones don't count as pending.
      .findOne({ userId, command, consumedAt: null, createdAt: { $gte: new Date(now.getTime() - 15 * 60 * 1000) } });
    if (pending) {
      return NextResponse.json({ success: true, queued: false, message: `A ${command} command is already pending` });
    }

    await db.collection('automation_commands').insertOne({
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
