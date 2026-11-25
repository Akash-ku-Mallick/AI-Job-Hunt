import { requireAuth } from '@/app/lib/auth';
import { NextResponse } from 'next/server';
import fs from 'fs';
import path from 'path';

const projectRoot = path.join(process.cwd(), '..');
const statusFile = path.join(projectRoot, '.pipeline_status.json');
const pauseFile = path.join(projectRoot, '.pipeline_pause');

export async function POST(request: Request) {
  const authCheck = await requireAuth(request);
  if (authCheck.errorResponse) return authCheck.errorResponse;

  try {
    if (fs.existsSync(statusFile)) {
      const statusData = JSON.parse(fs.readFileSync(statusFile, 'utf8'));
      if (statusData.status === 'Paused') {
        // Delete the pause lock file
        if (fs.existsSync(pauseFile)) {
          fs.unlinkSync(pauseFile);
        }
        
        // Update status file to Running
        statusData.status = 'Running';
        fs.writeFileSync(statusFile, JSON.stringify(statusData));
        
        return NextResponse.json({ success: true, status: 'Running' });
      }
    }
    return NextResponse.json({ error: "Pipeline is not paused" }, { status: 400 });
  } catch (error) {
    return NextResponse.json({ error: "Failed to resume pipeline" }, { status: 500 });
  }
}
