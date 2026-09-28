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
      if (statusData.status === 'Running') {
        // Create the pause lock file
        fs.writeFileSync(pauseFile, '');
        
        // Update status file to Paused
        statusData.status = 'Paused';
        fs.writeFileSync(statusFile, JSON.stringify(statusData));
        
        return NextResponse.json({ success: true, status: 'Paused' });
      }
    }
    return NextResponse.json({ error: "Pipeline is not running" }, { status: 400 });
  } catch (error) {
    return NextResponse.json({ error: "Failed to pause pipeline" }, { status: 500 });
  }
}
