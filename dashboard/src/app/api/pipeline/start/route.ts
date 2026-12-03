import { NextResponse } from 'next/server';
import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';
import { requireAuth } from '@/app/lib/auth';

const projectRoot = path.join(process.cwd(), '..');
const logFile = path.join(projectRoot, '.pipeline.log');
const statusFile = path.join(projectRoot, '.pipeline_status.json');

export async function POST(request: Request) {
  try {
    // The pipeline runs with the caller's own search config, resume and job list
    const { user: authUser, errorResponse } = await requireAuth(request);
    if (errorResponse) return errorResponse;

    // Check if already running
    if (fs.existsSync(statusFile)) {
      const statusData = JSON.parse(fs.readFileSync(statusFile, 'utf8'));
      if (statusData.status === 'Running') {
        try {
          process.kill(statusData.pid, 0); // Check if process exists
          return NextResponse.json({ error: "Pipeline is already running." }, { status: 400 });
        } catch (e) {
          // Process does not exist, safe to start a new one
        }
      }
    }

    // Never run alongside an automation-worker run or an MCP scrape (scrape_jobs) that is still alive
    const isAlive = (pid: unknown) => {
      const n = Number(pid);
      if (!Number.isInteger(n) || n <= 0) return false;
      try { process.kill(n, 0); return true; } catch { return false; }
    };
    const readText = (file: string) => { try { return fs.readFileSync(file, 'utf8'); } catch { return ''; } };
    const lockPid = readText(path.join(projectRoot, '.automation_run.lock')).trim();
    if (lockPid && isAlive(lockPid)) {
      return NextResponse.json({ error: "The automation worker is running a scrape. Try again when it finishes." }, { status: 409 });
    }
    try {
      const mcp = JSON.parse(readText(path.join(projectRoot, '.mcp_scrape.json')) || '{}');
      if (mcp.status === 'running' && isAlive(mcp.pid)) {
        return NextResponse.json({ error: `A scrape started from MCP (run ${mcp.runId}) is still running. Wait for it or stop it with stop_scrape.` }, { status: 409 });
      }
    } catch {
      // unreadable marker: ignore
    }

    // Read autoApply, clearData, and sources from request body
    let autoApply = false;
    let clearData = false;
    let workers = 3;
    let sources: string[] = ['linkedin']; // default
    try {
      const body = await request.json();
      const cfg = (body && typeof body === 'object' && body.config) ? body.config : (body || {});
      autoApply = cfg.autoApply === true || body?.autoApply === true;
      clearData = cfg.clearData === true || body?.clearData === true;
      if (typeof cfg.workers === 'number' && cfg.workers > 0) {
        workers = cfg.workers;
      } else if (typeof body?.workers === 'number' && body.workers > 0) {
        workers = body.workers;
      }

      const candidateSources = cfg.sources || body?.sources;
      if (Array.isArray(candidateSources) && candidateSources.length > 0) {
        sources = candidateSources
          .map((s: any) => String(s).toLowerCase().trim())
          .filter((s: string) => s === 'linkedin' || s === 'indeed' || s === 'hirist' || s === 'naukri' || s === 'wellfound' || s === 'greenhouse');
      }
    } catch (e) {
      // ignore
    }

    if (!sources || sources.length === 0) {
      return NextResponse.json(
        { error: "Please select at least one valid source (LinkedIn, Indeed, Hirist, Naukri, Wellfound, or MyGreenhouse)." },
        { status: 400 }
      );
    }

    if (clearData) {
      const jobsFile = path.join(projectRoot, 'frontend_jobs.json');
      if (fs.existsSync(jobsFile)) {
        fs.writeFileSync(jobsFile, '[]');
      }
      const outputsDir = path.join(projectRoot, 'outputs');
      if (fs.existsSync(outputsDir)) {
        fs.rmSync(outputsDir, { recursive: true, force: true });
        fs.mkdirSync(outputsDir);
      }
    }

    // Reset log and structured event files, and remove any existing pause lock
    fs.writeFileSync(logFile, '');
    fs.writeFileSync(path.join(projectRoot, '.pipeline_events.jsonl'), '');
    const pauseFile = path.join(projectRoot, '.pipeline_pause');
    if (fs.existsSync(pauseFile)) {
      fs.unlinkSync(pauseFile);
    }

    // Spawn the python process
    const args = ['-u', 'scraper_pipeline.py', '--workers', String(workers)];
    if (autoApply) {
      args.push('--auto-apply');
    }
    args.push('--sources', ...sources);
    args.push('--user-id', authUser!.userId);

    const venvPythonWin = path.join(projectRoot, 'venv', 'Scripts', 'python.exe');
    const venvPythonPosix = path.join(projectRoot, 'venv', 'bin', 'python');
    let pythonCmd = 'python';
    if (fs.existsSync(venvPythonWin)) {
      pythonCmd = venvPythonWin;
    } else if (fs.existsSync(venvPythonPosix)) {
      pythonCmd = venvPythonPosix;
    }

    const pythonProcess = spawn(pythonCmd, args, {
      cwd: projectRoot,
      env: { ...process.env, PYTHONIOENCODING: 'utf8' },
    });

    const pid = pythonProcess.pid;
    const initialStatus = { status: 'Running', pid, exitCode: null, sources };
    fs.writeFileSync(statusFile, JSON.stringify(initialStatus));

    // Create streams to log file
    const logStream = fs.createWriteStream(logFile, { flags: 'a' });
    
    pythonProcess.stdout.pipe(logStream);
    pythonProcess.stderr.pipe(logStream);

    pythonProcess.on('close', (code) => {
      const finalStatus = { status: code === 0 ? 'Success' : 'Failed', pid, exitCode: code, sources };
      fs.writeFileSync(statusFile, JSON.stringify(finalStatus));
    });

    return NextResponse.json({ success: true, pid });
  } catch (error) {
    console.error("Error starting pipeline:", error);
    return NextResponse.json({ error: "Failed to start pipeline" }, { status: 500 });
  }
}
