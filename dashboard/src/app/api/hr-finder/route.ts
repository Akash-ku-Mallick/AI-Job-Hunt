import { requireAuth, unauthorizedResponse } from '@/app/lib/auth';
import { getDb } from '@/app/lib/db';
import { NextResponse } from 'next/server';
import { ObjectId } from 'mongodb';
import { spawn } from 'child_process';
import path from 'path';
import fs from 'fs';

export const dynamic = 'force-dynamic';

const TIMEOUT_MS = 20_000;

function resolvePython(rootDir: string): string {
  const win = path.join(rootDir, 'venv', 'Scripts', 'python.exe');
  const posix = path.join(rootDir, 'venv', 'bin', 'python');
  if (fs.existsSync(win)) return win;
  if (fs.existsSync(posix)) return posix;
  return 'python';
}

function lastJsonObject(stdout: string): Record<string, unknown> | null {
  const lines = stdout.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  for (let i = lines.length - 1; i >= 0; i--) {
    if (!lines[i].startsWith('{')) continue;
    try {
      const parsed = JSON.parse(lines[i]);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed;
    } catch {
      // keep looking
    }
  }
  return null;
}

function runFinder(rootDir: string, jobRef: string, userId: string): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    const args = ['-m', 'hr_finder.cli', 'find', '--job-ref', jobRef, '--user-id', userId];
    const child = spawn(resolvePython(rootDir), args, {
      cwd: rootDir,
      shell: false,
      env: { ...process.env, PYTHONIOENCODING: 'utf8', PYTHONUTF8: '1' },
    });
    let stdout = '';
    let settled = false;
    const finish = (fn: () => void) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      fn();
    };
    const timer = setTimeout(() => {
      child.kill();
      finish(() => reject(new Error('Recruiter lookup timed out.')));
    }, TIMEOUT_MS);

    child.stdout.on('data', (d) => {
      stdout += d.toString();
    });
    child.stderr.on('data', () => {
      // intentionally discarded (never forwarded to the client)
    });
    child.on('error', () => finish(() => reject(new Error('Could not start the recruiter finder.'))));
    child.on('close', () => {
      finish(() => {
        const parsed = lastJsonObject(stdout);
        if (parsed) resolve(parsed);
        else reject(new Error('Recruiter finder returned no result.'));
      });
    });
  });
}

export async function POST(request: Request) {
  const authCheck = await requireAuth(request);
  if (authCheck.errorResponse || !authCheck.user) return authCheck.errorResponse ?? unauthorizedResponse();

  let jobRef = '';
  try {
    const body = await request.json();
    jobRef = typeof body?.jobRef === 'string' ? body.jobRef.trim() : '';
  } catch {
    // fall through to validation
  }
  if (!jobRef) return NextResponse.json({ error: 'jobRef is required.' }, { status: 400 });

  const userId = authCheck.user.userId;
  if (!ObjectId.isValid(userId)) return unauthorizedResponse();

  try {
    const db = await getDb();
    if (!db) return NextResponse.json({ error: 'Database unavailable.' }, { status: 503 });
    const job = await db
      .collection('jobs')
      .findOne({ ReferenceURL: jobRef, userId: new ObjectId(userId) }, { projection: { _id: 1 } });
    if (!job) return NextResponse.json({ error: 'Job not found.' }, { status: 404 });
  } catch (error) {
    console.error('[hr-finder] job lookup failed:', error);
    return NextResponse.json({ error: 'Failed to look up job.' }, { status: 500 });
  }

  try {
    const result = await runFinder(path.join(process.cwd(), '..'), jobRef, userId);
    return NextResponse.json(result);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Recruiter finder failed.';
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
