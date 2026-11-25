import { requireAuth } from '@/app/lib/auth';
import { NextResponse } from 'next/server';
import fs from 'fs';
import path from 'path';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const authCheck = await requireAuth(request);
  if (authCheck.errorResponse) return authCheck.errorResponse;

  const logFilePath = path.join(process.cwd(), '..', '.scraper.log');
  
  let logs = "";
  if (fs.existsSync(logFilePath)) {
    logs = fs.readFileSync(logFilePath, 'utf-8');
  }

  // Determine status based on logs
  let status = "Idle";
  if (logs.includes("Starting Authenticated Scraper Module")) {
    status = "Running";
  }
  
  if (logs.includes("Process forcefully terminated by user")) {
    status = "Failed"; // Or Stopped
  } else if (logs.includes("Process exited with code 0")) {
    status = "Success";
  } else if (logs.includes("Process exited with code") || logs.includes("Error:") || logs.includes("Failed to")) {
    status = "Failed";
  }
  
  // If the log suggests it's running but the PID file is gone (e.g. server restart or orphaned process)
  const pidFilePath = path.join(process.cwd(), '..', '.scraper.pid');
  if (status === "Running" && !fs.existsSync(pidFilePath)) {
    status = "Failed";
  }

  return NextResponse.json({ status, logs });
}
