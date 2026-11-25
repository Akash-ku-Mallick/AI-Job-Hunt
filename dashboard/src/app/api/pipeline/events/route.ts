import { requireAuth } from '@/app/lib/auth';
import { NextRequest } from 'next/server';
import fs from 'fs';
import path from 'path';
import { readAuthRequired } from '@/app/lib/automation';

export const dynamic = 'force-dynamic';

function getPipelineData() {
  const projectRoot = path.join(process.cwd(), '..');
  const logFile = path.join(projectRoot, '.pipeline.log');
  const statusFile = path.join(projectRoot, '.pipeline_status.json');

  let status = 'Idle';
  let logs = '';
  let exitCode = null;

  if (fs.existsSync(statusFile)) {
    try {
      const statusData = JSON.parse(fs.readFileSync(statusFile, 'utf8'));
      status = statusData.status;
      exitCode = statusData.exitCode;
      if (status === 'Running') {
        try {
          process.kill(statusData.pid, 0);
        } catch {
          status = 'Failed';
        }
      }
    } catch {
      // Ignored
    }
  }

  if (fs.existsSync(logFile)) {
    logs = fs.readFileSync(logFile, 'utf8');
  }

  const { authRequired, authMessage } = readAuthRequired();
  return { status, logs, exitCode, authRequired, authMessage };
}

export async function GET(req: NextRequest) {
  const authCheck = await requireAuth(req);
  if (authCheck.errorResponse) return authCheck.errorResponse;

  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    start(controller) {
      const initialData = getPipelineData();
      controller.enqueue(encoder.encode(`data: ${JSON.stringify(initialData)}\n\n`));

      let lastLogs = initialData.logs;
      let lastStatus = initialData.status;
      let lastAuth = JSON.stringify(initialData.authRequired);

      const interval = setInterval(() => {
        try {
          const current = getPipelineData();
          const currentAuth = JSON.stringify(current.authRequired);
          if (current.logs !== lastLogs || current.status !== lastStatus || currentAuth !== lastAuth) {
            lastLogs = current.logs;
            lastStatus = current.status;
            lastAuth = currentAuth;
            controller.enqueue(encoder.encode(`data: ${JSON.stringify(current)}\n\n`));
          }
        } catch {
          // Stream controller closed
        }
      }, 1000);

      req.signal.addEventListener('abort', () => {
        clearInterval(interval);
        try {
          controller.close();
        } catch {
          // Already closed
        }
      });
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      'Connection': 'keep-alive',
    },
  });
}
