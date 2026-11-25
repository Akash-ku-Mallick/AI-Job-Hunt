import { requireAuth } from '@/app/lib/auth';
import { NextResponse } from 'next/server';
import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';

const projectRoot = path.join(process.cwd(), '..');

export async function POST(request: Request) {
  const authCheck = await requireAuth(request);
  if (authCheck.errorResponse) return authCheck.errorResponse;

  try {
    const body = await request.json();
    const referenceUrl = body.referenceUrl || body.url || body.jobId;
    const autoApply = body.autoApply === true;

    if (!referenceUrl) {
      return NextResponse.json({ error: "Missing required parameter 'referenceUrl'." }, { status: 400 });
    }

    // Spawn python main.py targeted for this single job
    const args = ['-u', 'main.py', '--job-url', referenceUrl, '--force-rerun'];
    if (autoApply) {
      args.push('--auto-apply');
    }

    const venvPythonWin = path.join(projectRoot, 'venv', 'Scripts', 'python.exe');
    const venvPythonPosix = path.join(projectRoot, 'venv', 'bin', 'python');
    let pythonCmd = 'python';
    if (fs.existsSync(venvPythonWin)) {
      pythonCmd = venvPythonWin;
    } else if (fs.existsSync(venvPythonPosix)) {
      pythonCmd = venvPythonPosix;
    }

    const logFile = path.join(projectRoot, '.pipeline.log');
    const logStream = fs.createWriteStream(logFile, { flags: 'a' });
    logStream.write(`\n--- Single Job Targeted Rerun triggered for: ${referenceUrl} ---\n`);

    const pythonProcess = spawn(pythonCmd, args, {
      cwd: projectRoot,
      env: { ...process.env, PYTHONIOENCODING: 'utf8' },
    });

    pythonProcess.stdout.pipe(logStream);
    pythonProcess.stderr.pipe(logStream);

    return NextResponse.json({ success: true, pid: pythonProcess.pid, referenceUrl });
  } catch (error) {
    console.error("Error in rerun-job route:", error);
    return NextResponse.json({ error: "Failed to rerun job pipeline" }, { status: 500 });
  }
}
