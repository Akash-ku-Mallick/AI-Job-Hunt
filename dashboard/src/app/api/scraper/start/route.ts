import { NextResponse } from 'next/server';
import { spawn } from 'child_process';
import { execSync } from 'child_process';
import path from 'path';
import fs from 'fs';

const logFilePath = path.join(process.cwd(), '..', '.scraper.log');
const pidFilePath = path.join(process.cwd(), '..', '.scraper.pid');

export async function POST() {
  if (fs.existsSync(pidFilePath)) {
    return NextResponse.json({ error: "Scraper is already running" }, { status: 400 });
  }

  // Clear old logs
  fs.writeFileSync(logFilePath, '', 'utf-8');
  
  const scriptPath = path.join(process.cwd(), '..', 'authenticated_scraper.py');
  
  const child = spawn('python', [scriptPath], {
    cwd: path.join(process.cwd(), '..'),
    env: { ...process.env, PYTHONIOENCODING: 'utf8' }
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

export async function DELETE() {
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
