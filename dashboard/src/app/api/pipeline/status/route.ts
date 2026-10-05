import { requireAuth } from '@/app/lib/auth';
import { NextResponse } from 'next/server';
import fs from 'fs';
import path from 'path';
import { readAuthRequired } from '@/app/lib/automation';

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

    // Providers that are logged out (e.g. LinkedIn authwall) - from .pipeline_status.json / .pipeline_auth.json
    const { authRequired, authMessage } = readAuthRequired();

    return NextResponse.json({ status, logs, exitCode, sources, authRequired, authMessage });
  } catch (error) {
    console.error("Error reading pipeline status:", error);
    return NextResponse.json({ error: "Failed to read pipeline status" }, { status: 500 });
  }
}
