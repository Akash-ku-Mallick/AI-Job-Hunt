import { requireAuth } from '@/app/lib/auth';
import { NextResponse } from 'next/server';
import fs from 'fs';
import path from 'path';

const projectRoot = path.join(process.cwd(), '..');
const logFile = path.join(projectRoot, '.pipeline.log');
const statusFile = path.join(projectRoot, '.pipeline_status.json');

export async function GET(request: Request) {
  const authCheck = await requireAuth(request);
  if (authCheck.errorResponse) return authCheck.errorResponse;

  try {
    let status = 'Idle';
    let logs = '';
    let exitCode = null;

    let sources: string[] = [];
    if (fs.existsSync(statusFile)) {
      const statusData = JSON.parse(fs.readFileSync(statusFile, 'utf8'));
      status = statusData.status;
      exitCode = statusData.exitCode;
      if (Array.isArray(statusData.sources)) {
        sources = statusData.sources;
      }
      
      // If it's supposedly running, check if process actually exists
      if (status === 'Running') {
        try {
          process.kill(statusData.pid, 0);
        } catch (e) {
          status = 'Failed'; // Process died without 'close' event triggering status update
        }
      }
    }

    if (fs.existsSync(logFile)) {
      logs = fs.readFileSync(logFile, 'utf8');
    }

    return NextResponse.json({ status, logs, exitCode, sources });
  } catch (error) {
    console.error("Error reading pipeline status:", error);
    return NextResponse.json({ error: "Failed to read pipeline status" }, { status: 500 });
  }
}
