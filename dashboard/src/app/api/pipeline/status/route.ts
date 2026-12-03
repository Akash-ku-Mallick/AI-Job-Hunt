import { requireAuth } from '@/app/lib/auth';
import { NextResponse } from 'next/server';
import path from 'path';
import { getPipelineTelemetrySnapshot } from '@/app/lib/pipelineTelemetry';

const projectRoot = path.join(process.cwd(), '..');

export async function GET(request: Request) {
  const authCheck = await requireAuth(request);
  if (authCheck.errorResponse) return authCheck.errorResponse;

  try {
    return NextResponse.json(getPipelineTelemetrySnapshot(projectRoot));
  } catch (error) {
    console.error("Error reading pipeline status:", error);
    return NextResponse.json({ error: "Failed to read pipeline status" }, { status: 500 });
  }
}
