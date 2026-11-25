import { requireAuth } from '@/app/lib/auth';
import { NextRequest } from 'next/server';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const authCheck = await requireAuth(req);
  if (authCheck.errorResponse) return authCheck.errorResponse;

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    start(controller) {
      const steps = [
        { step: 1, label: 'Evaluating Job Description & candidate match...', progress: 25 },
        { step: 2, label: 'Scraping referee LinkedIn profile details & activity...', progress: 50 },
        { step: 3, label: 'Researching organization standard referral policy...', progress: 75 },
        { step: 4, label: 'Synthesizing referral request pitch via local LLM...', progress: 100 },
      ];

      let index = 0;
      const interval = setInterval(() => {
        if (index < steps.length) {
          controller.enqueue(
            encoder.encode(`data: ${JSON.stringify({ success: true, ...steps[index] })}\n\n`)
          );
          index++;
        } else {
          controller.enqueue(
            encoder.encode(`data: ${JSON.stringify({ success: true, status: 'completed', progress: 100 })}\n\n`)
          );
          clearInterval(interval);
          try { controller.close(); } catch {}
        }
      }, 1000);

      req.signal.addEventListener('abort', () => {
        clearInterval(interval);
        try { controller.close(); } catch {}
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
