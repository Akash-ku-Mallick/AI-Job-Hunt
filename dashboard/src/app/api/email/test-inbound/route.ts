import { requireAuth } from '@/app/lib/auth';
import { NextResponse } from 'next/server';
import { spawn } from 'child_process';
import path from 'path';
import fs from 'fs';

export async function POST(request: Request) {
  const authCheck = await requireAuth(request);
  if (authCheck.errorResponse) return authCheck.errorResponse;

  try {
    const body = await request.json();
    const { action, telegramMessage } = body;

    const workspaceRoot = path.join(process.cwd(), '..');
    const pythonExe = path.join(workspaceRoot, 'venv', 'Scripts', 'python.exe');
    const scriptPath = path.join(workspaceRoot, 'email_watcher.py');

    if (!fs.existsSync(pythonExe) || !fs.existsSync(scriptPath)) {
      return NextResponse.json({ error: "Python background watcher environment not found" }, { status: 500 });
    }

    if (action === "test_telegram") {
      if (!telegramMessage) {
        return NextResponse.json({ error: "Telegram test message text is required." }, { status: 400 });
      }

      console.log(`Testing telegram notification via python script: ${telegramMessage}`);
      return new Promise<Response>((resolve) => {
        const child = spawn(pythonExe, [scriptPath, '--telegram-test', telegramMessage], { cwd: workspaceRoot });
        
        let stdout = "";
        let stderr = "";
        child.stdout.on('data', (data) => stdout += data.toString());
        child.stderr.on('data', (data) => stderr += data.toString());
        
        child.on('close', (code) => {
          if (code === 0) {
            resolve(NextResponse.json({ success: true, stdout }));
          } else {
            const errorMsg = stderr.trim() || stdout.trim() || `Process failed with code ${code}`;
            resolve(NextResponse.json({ error: errorMsg }, { status: 500 }));
          }
        });
      });
    }

    if (action === "poll_now") {
      console.log("Triggering manual inbox poll from frontend...");
      return new Promise<Response>((resolve) => {
        const child = spawn(pythonExe, [scriptPath, '--poll', '--json'], { cwd: workspaceRoot });
        
        let stdout = "";
        let stderr = "";
        child.stdout.on('data', (data) => stdout += data.toString());
        child.stderr.on('data', (data) => stderr += data.toString());
        
        child.on('close', (code) => {
          if (code === 0) {
            const jsonLine = stdout.trim().split(/\r?\n/).reverse().find((l) => l.trim().startsWith('{'));
            let stats: Record<string, any> = {};
            if (jsonLine) {
              try { stats = JSON.parse(jsonLine); } catch {}
            }
            resolve(NextResponse.json({ success: true, ...stats, stdout }));
          } else {
            const errorMsg = stderr.trim() || stdout.trim() || `Polling failed with code ${code}`;
            resolve(NextResponse.json({ error: errorMsg }, { status: 500 }));
          }
        });
      });
    }

    return NextResponse.json({ error: "Invalid action request" }, { status: 400 });
  } catch (error: any) {
    console.error("Test inbound error:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
