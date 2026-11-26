import fs from 'fs';
import path from 'path';
import { NextResponse } from 'next/server';
import { requireAuth, unauthorizedResponse } from '@/app/lib/auth';
import { getDb } from '@/app/lib/db';
import {
  isPidAlive,
  killProcessTree,
  readCampaignWorkerLockPid,
  readCampaignWorkerState,
  readWorkerLockPid,
  readWorkerState,
  spawnDetached,
} from '@/app/lib/automation';
import { projectRoot } from '@/app/lib/python';

export const dynamic = 'force-dynamic';

async function getSchedulerStatus() {
  const db = await getDb();
  const campLockPid = readCampaignWorkerLockPid();
  const autoLockPid = readWorkerLockPid();

  if (!db) {
    const campaignAlive = !!(campLockPid && isPidAlive(campLockPid));
    const automationAlive = !!(autoLockPid && isPidAlive(autoLockPid));
    return {
      campaignWorkerOnline: campaignAlive,
      automationWorkerOnline: automationAlive,
      schedulerOnline: campaignAlive || automationAlive,
      pid: campaignAlive ? campLockPid : automationAlive ? autoLockPid : null,
      heartbeatAt: null,
      dbConnected: false,
    };
  }

  const [campState, autoState] = await Promise.all([
    readCampaignWorkerState(db),
    readWorkerState(db),
  ]);

  const campaignWorkerOnline = campState.online || !!(campLockPid && isPidAlive(campLockPid));
  const automationWorkerOnline = autoState.online || !!(autoLockPid && isPidAlive(autoLockPid));
  const schedulerOnline = campaignWorkerOnline || automationWorkerOnline;

  return {
    campaignWorkerOnline,
    automationWorkerOnline,
    schedulerOnline,
    pid: campaignWorkerOnline ? (campLockPid ?? campState.pid) : automationWorkerOnline ? (autoLockPid ?? autoState.pid) : null,
    heartbeatAt: campaignWorkerOnline ? campState.heartbeatAt : autoState.heartbeatAt,
    dbConnected: true,
  };
}

export async function GET(request: Request) {
  const auth = await requireAuth(request);
  if (auth.errorResponse || !auth.user) return auth.errorResponse ?? unauthorizedResponse();
  try {
    return NextResponse.json(await getSchedulerStatus());
  } catch (error) {
    console.error('outreach worker status failed:', error);
    return NextResponse.json({ error: 'Failed to check campaign scheduler status' }, { status: 500 });
  }
}

/**
 * Starts the standalone campaign scheduler (`python -m campaigns.cli loop`) without job scraping.
 */
export async function POST(request: Request) {
  const auth = await requireAuth(request);
  if (auth.errorResponse || !auth.user) return auth.errorResponse ?? unauthorizedResponse();
  try {
    const db = await getDb();
    if (!db) return NextResponse.json({ error: 'Database unavailable' }, { status: 503 });

    const status = await getSchedulerStatus();
    if (status.schedulerOnline) {
      return NextResponse.json({
        success: true,
        alreadyRunning: true,
        ...status,
        message: status.automationWorkerOnline
          ? 'Full automation worker is already running campaigns.'
          : 'Campaign scheduler is already running.',
      });
    }

    const logFile = path.join(projectRoot, 'logs', 'campaign_worker.log');
    const pid = await spawnDetached(['-m', 'campaigns.cli', 'loop'], logFile);
    await db.collection<{ _id: string }>('automation_heartbeat').updateOne(
      { _id: 'campaign_worker' },
      { $set: { updatedAt: new Date(), pid, mode: 'campaigns_only', stopped: false } },
      { upsert: true }
    );

    return NextResponse.json({
      success: true,
      pid,
      message: 'Campaign scheduler started (outreach only — no job scraping).',
    });
  } catch (error) {
    console.error('start campaign worker failed:', error);
    return NextResponse.json({ error: 'Could not start the campaign scheduler' }, { status: 500 });
  }
}

/**
 * Stops only the standalone campaign scheduler (`campaigns.cli loop`). Leaves the full automation worker alone.
 */
export async function DELETE(request: Request) {
  const auth = await requireAuth(request);
  if (auth.errorResponse || !auth.user) return auth.errorResponse ?? unauthorizedResponse();
  try {
    const db = await getDb();
    if (!db) return NextResponse.json({ error: 'Database unavailable' }, { status: 503 });

    const campState = await readCampaignWorkerState(db);
    const lockPid = readCampaignWorkerLockPid();
    const pids = Array.from(new Set([lockPid, campState.online ? campState.pid : null].filter((p): p is number => !!p)));
    const alive = pids.filter((p) => isPidAlive(p));

    if (!campState.online && alive.length === 0) {
      const autoState = await readWorkerState(db);
      const autoPid = readWorkerLockPid();
      if (autoState.online || (autoPid && isPidAlive(autoPid))) {
        return NextResponse.json(
          { error: 'Campaigns are currently driven by the full Automation worker. Stop it from the Automation page.' },
          { status: 409 }
        );
      }
      return NextResponse.json({ success: true, stopped: false, message: 'Campaign scheduler is not running' });
    }

    for (const pid of alive) {
      await killProcessTree(pid);
    }

    const lockPath = path.join(projectRoot, '.campaign_worker.lock');
    if (fs.existsSync(lockPath)) {
      try {
        fs.unlinkSync(lockPath);
      } catch {
        // ignore
      }
    }

    await db.collection<{ _id: string }>('automation_heartbeat').updateOne(
      { _id: 'campaign_worker' },
      { $set: { stopped: true, stoppedAt: new Date() } },
      { upsert: true }
    );

    return NextResponse.json({ success: true, stopped: true, message: 'Campaign scheduler stopped' });
  } catch (error) {
    console.error('stop campaign worker failed:', error);
    return NextResponse.json({ error: 'Could not stop the campaign scheduler' }, { status: 500 });
  }
}
