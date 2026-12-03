import { requireAuth } from '@/app/lib/auth';
import { NextRequest } from 'next/server';
import path from 'path';
import { getPipelineTelemetrySnapshot } from '@/app/lib/pipelineTelemetry';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const authCheck = await requireAuth(req);
  if (authCheck.errorResponse) return authCheck.errorResponse;

  const projectRoot = path.join(process.cwd(), '..');
  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    start(controller) {
      const initialData = getPipelineTelemetrySnapshot(projectRoot);
      controller.enqueue(encoder.encode(`data: ${JSON.stringify(initialData)}\n\n`));

      let lastLogs = initialData.logs;
      let lastStatus = initialData.status;
      let lastAuth = JSON.stringify(initialData.authRequired);
      let lastEventsCount = initialData.events.length;
      let lastSeq = initialData.events[initialData.events.length - 1]?.seq ?? 0;

      const interval = setInterval(() => {
        try {
          const current = getPipelineTelemetrySnapshot(projectRoot);
          const currentAuth = JSON.stringify(current.authRequired);
          const currentSeq = current.events[current.events.length - 1]?.seq ?? 0;
          const eventsChanged = current.events.length !== lastEventsCount || currentSeq !== lastSeq;

          if (current.logs !== lastLogs || current.status !== lastStatus || currentAuth !== lastAuth || eventsChanged) {
            lastLogs = current.logs;
            lastStatus = current.status;
            lastAuth = currentAuth;
            lastEventsCount = current.events.length;
            lastSeq = currentSeq;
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
