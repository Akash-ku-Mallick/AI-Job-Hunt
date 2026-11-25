import { requireAuth } from '@/app/lib/auth';
import { NextRequest } from 'next/server';
import fs from 'fs';
import path from 'path';

export const dynamic = 'force-dynamic';

function getScraperData() {
  const logFilePath = path.join(process.cwd(), '..', '.scraper.log');
  const pidFilePath = path.join(process.cwd(), '..', '.scraper.pid');

  let logs = '';
  if (fs.existsSync(logFilePath)) {
    logs = fs.readFileSync(logFilePath, 'utf-8');
  }

  let status = 'Idle';
  if (logs.includes('Starting Authenticated Scraper Module')) {
    status = 'Running';
  }

  if (logs.includes('Process forcefully terminated by user')) {
    status = 'Failed';
  } else if (logs.includes('Process exited with code 0')) {
    status = 'Success';
  } else if (
    logs.includes('Process exited with code') ||
    logs.includes('Error:') ||
    logs.includes('Failed to')
  ) {
    status = 'Failed';
  }

  if (status === 'Running' && !fs.existsSync(pidFilePath)) {
    status = 'Failed';
  }

  return { status, logs };
}

export async function GET(req: NextRequest) {
  const authCheck = await requireAuth(req);
  if (authCheck.errorResponse) return authCheck.errorResponse;

  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    start(controller) {
      const initialData = getScraperData();
      controller.enqueue(encoder.encode(`data: ${JSON.stringify(initialData)}\n\n`));

      let lastLogs = initialData.logs;
      let lastStatus = initialData.status;

      const interval = setInterval(() => {
        try {
          const current = getScraperData();
          if (current.logs !== lastLogs || current.status !== lastStatus) {
            lastLogs = current.logs;
            lastStatus = current.status;
            controller.enqueue(encoder.encode(`data: ${JSON.stringify(current)}\n\n`));
          }
        } catch {
          // Controller closed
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
