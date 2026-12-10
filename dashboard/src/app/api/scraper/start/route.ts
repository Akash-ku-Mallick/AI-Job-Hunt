import { requireAuth } from '@/app/lib/auth';
import { NextResponse } from 'next/server';
import { spawn } from 'child_process';
import { execSync } from 'child_process';
import path from 'path';
import fs from 'fs';

const logFilePath = path.join(process.cwd(), '..', '.scraper.log');
const pidFilePath = path.join(process.cwd(), '..', '.scraper.pid');

export async function POST(request: Request) {
  const authCheck = await requireAuth(request);
  if (authCheck.errorResponse) return authCheck.errorResponse;

  if (fs.existsSync(pidFilePath)) {
    return NextResponse.json({ error: "Scraper is already running" }, { status: 400 });
  }

  // Clear old logs
  fs.writeFileSync(logFilePath, '', 'utf-8');
  
  const rootDir = path.join(process.cwd(), '..');
  const scriptPath = path.join(rootDir, 'authenticated_scraper.py');
  
  const venvPythonWin = path.join(rootDir, 'venv', 'Scripts', 'python.exe');
  const venvPythonPosix = path.join(rootDir, 'venv', 'bin', 'python');
  let pythonCmd = 'python';
  if (fs.existsSync(venvPythonWin)) {
    pythonCmd = venvPythonWin;
  } else if (fs.existsSync(venvPythonPosix)) {
    pythonCmd = venvPythonPosix;
  }

  const child = spawn(pythonCmd, [scriptPath], {
    cwd: rootDir,
    env: { ...process.env, PYTHONIOENCODING: 'utf8', ...(authCheck.user?.userId ? { JOB_HUNT_USER_ID: authCheck.user.userId } : {}) }
  });

  if (child.pid) {
    fs.writeFileSync(pidFilePath, child.pid.toString(), 'utf-8');
  }

  child.stdout.on('data', (data: Buffer) => {
    fs.appendFileSync(logFilePath, data.toString(), 'utf-8');
  });

  child.stderr.on('data', (data: Buffer) => {
    fs.appendFileSync(logFilePath, data.toString(), 'utf-8');
  });

  child.on('close', (code: number) => {
    fs.appendFileSync(logFilePath, `\n\nProcess exited with code ${code}\n`, 'utf-8');
    if (fs.existsSync(pidFilePath)) {
      fs.unlinkSync(pidFilePath);
    }
  });

  return NextResponse.json({ success: true, message: "Scraper started" });
}

export async function DELETE(request: Request) {
  const authCheck = await requireAuth(request);
  if (authCheck.errorResponse) return authCheck.errorResponse;

  if (fs.existsSync(pidFilePath)) {
    try {
      const pid = fs.readFileSync(pidFilePath, 'utf-8').trim();
      if (pid) {
        if (process.platform === 'win32') {
          execSync(`taskkill /PID ${pid} /T /F`);
        } else {
          process.kill(parseInt(pid), 'SIGKILL');
        }
      }
    } catch (e) {
      console.error("Failed to kill scraper process", e);
    }
    
    try {
      fs.appendFileSync(logFilePath, `\n\nProcess forcefully terminated by user.\n`, 'utf-8');
      if (fs.existsSync(pidFilePath)) {
        fs.unlinkSync(pidFilePath);
      }
    } catch(e) {}
    
    return NextResponse.json({ success: true, message: "Scraper stopped" });
  }
  return NextResponse.json({ success: false, message: "Scraper not running" });
}
