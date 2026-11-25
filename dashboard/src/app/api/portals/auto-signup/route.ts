import { requireAuth } from '@/app/lib/auth';
import { NextResponse } from 'next/server';
import { getDb } from '@/app/lib/db';
import { spawn } from 'child_process';
import path from 'path';

export async function POST(request: Request) {
  const authCheck = await requireAuth(request);
  if (authCheck.errorResponse) return authCheck.errorResponse;

  try {
    const db = await getDb();
    if (!db) {
      return NextResponse.json(
        { error: 'Could not connect to MongoDB database.' },
        { status: 500 }
      );
    }

    const body = await request.json();
    const { portal_id, engine = 'hybrid' } = body;

    if (!portal_id) {
      return NextResponse.json(
        { error: 'Missing required field: portal_id.' },
        { status: 400 }
      );
    }

    // Set initial status to RUNNING in automation_logs
    const logsColl = db.collection('automation_logs');
    await logsColl.updateOne(
      { portal_id },
      {
        $set: {
          portal_id,
          status: 'RUNNING',
          engine,
          logs: [`[${new Date().toLocaleTimeString()}] Triggered automated Playwright signup bot (${engine.toUpperCase()} mode) for ${portal_id}`],
          started_at: new Date(),
          updated_at: new Date()
        }
      },
      { upsert: true }
    );

    // Path to python executable in venv & bot script
    const projectRoot = path.join(process.cwd(), '..');
    const pythonExe = path.join(projectRoot, 'venv', 'Scripts', 'python.exe');
    const scriptPath = path.join(projectRoot, 'portal_signup_bot.py');

    // Spawn bot process silently without opening terminal window on Windows
    const botProcess = spawn(pythonExe, [scriptPath, '--portal_id', portal_id, '--engine', engine], {
      cwd: projectRoot,
      detached: true,
      windowsHide: true,
      stdio: 'ignore'
    });

    botProcess.unref();

    return NextResponse.json({
      success: true,
      message: `Automated Playwright signup bot launched for ${portal_id}`,
      portal_id,
      status: 'RUNNING'
    });
  } catch (error: any) {
    console.error('Error launching auto signup bot:', error);
    return NextResponse.json(
      { error: 'Failed to launch automated signup bot: ' + error.message },
      { status: 500 }
    );
  }
}

export async function GET(request: Request) {
  const authCheck = await requireAuth(request);
  if (authCheck.errorResponse) return authCheck.errorResponse;

  try {
    const db = await getDb();
    if (!db) {
      return NextResponse.json(
        { error: 'Could not connect to MongoDB database.' },
        { status: 500 }
      );
    }

    const { searchParams } = new URL(request.url);
    const portal_id = searchParams.get('portal_id');

    if (!portal_id) {
      return NextResponse.json(
        { error: 'Missing required query param: portal_id.' },
        { status: 400 }
      );
    }

    const logsColl = db.collection('automation_logs');
    const logDoc = await logsColl.findOne({ portal_id });

    return NextResponse.json({
      success: true,
      portal_id,
      log: logDoc || null
    });
  } catch (error: any) {
    return NextResponse.json(
      { error: 'Failed to fetch automation logs: ' + error.message },
      { status: 500 }
    );
  }
}
