import { requireAuth } from '@/app/lib/auth';
import { getDb } from '@/app/lib/db';
import { spawn } from 'child_process';
import path from 'path';
import fs from 'fs';

export async function POST(request: Request) {
  const authCheck = await requireAuth(request);
  if (authCheck.errorResponse) return authCheck.errorResponse;

  try {
    const { url, text, referenceUrl } = await request.json();

    const rootDir = path.join(process.cwd(), '..');
    const scriptPath = path.join(rootDir, 'jd_parser.py');

    const venvPythonWin = path.join(rootDir, 'venv', 'Scripts', 'python.exe');
    const venvPythonPosix = path.join(rootDir, 'venv', 'bin', 'python');
    let pythonCmd = 'python';
    if (fs.existsSync(venvPythonWin)) {
      pythonCmd = venvPythonWin;
    } else if (fs.existsSync(venvPythonPosix)) {
      pythonCmd = venvPythonPosix;
    }

    const args = [scriptPath];
    if (text) {
      args.push('--text', text);
    }
    const targetUrl = url || referenceUrl;
    if (targetUrl) {
      args.push('--url', targetUrl);
    }
    if (!text && !targetUrl) {
      return new Response(JSON.stringify({ error: 'url, referenceUrl, or text is required.' }), { status: 400 });
    }

    if (authCheck.user?.userId) {
      args.push('--user-id', authCheck.user.userId);
    }

    const encoder = new TextEncoder();

    const stream = new ReadableStream({
      async start(controller) {
        const sendEvent = (status: string, data: any) => {
          controller.enqueue(
            encoder.encode(JSON.stringify({ status, ...data }) + '\n')
          );
        };

        sendEvent('progress', {
          step: 1,
          totalSteps: 4,
          message: 'Running deep AI analysis with Groq Cloud...'
        });

        const child = spawn(pythonCmd, args, {
          cwd: rootDir,
          env: { ...process.env, PYTHONIOENCODING: 'utf8', PYTHONUTF8: '1' }
        });

        let stdoutData = '';
        let stderrData = '';

        child.stdout.on('data', (data) => {
          stdoutData += data.toString();
        });

        child.stderr.on('data', (data) => {
          const str = data.toString();
          stderrData += str;

          if (str.includes('Company research')) {
            sendEvent('progress', {
              step: 2,
              totalSteps: 4,
              message: 'Researching company tech stack & recent developments...'
            });
          } else if (str.includes('scoring') || str.includes('evaluation')) {
            sendEvent('progress', {
              step: 3,
              totalSteps: 4,
              message: 'Evaluating CV fit & calculating match probability...'
            });
          }
        });

        child.on('close', async (code) => {
          try {
            const jsonStart = stdoutData.indexOf('{');
            const jsonEnd = stdoutData.lastIndexOf('}');
            if (jsonStart !== -1 && jsonEnd !== -1) {
              const jsonString = stdoutData.substring(jsonStart, jsonEnd + 1);
              const parsedData = JSON.parse(jsonString);

              if (parsedData.success) {
                const db = await getDb();
                if (db && parsedData.job) {
                  try {
                    const jobsColl = db.collection('jobs');
                    const filter = parsedData.job.ReferenceURL
                      ? { ReferenceURL: parsedData.job.ReferenceURL }
                      : { Company: parsedData.job.Company, Title: parsedData.job.Title };
                    await jobsColl.updateOne(filter, { $set: parsedData.job }, { upsert: true });
                  } catch (e) {
                    console.warn('[Enrich API] Error updating enriched doc in MongoDB:', e);
                  }
                }

                sendEvent('complete', {
                  step: 4,
                  totalSteps: 4,
                  message: 'Full AI analysis complete!',
                  result: parsedData
                });
              } else {
                sendEvent('error', {
                  message: parsedData.error || 'Enrichment failed in python script'
                });
              }
            } else {
              sendEvent('error', {
                message: stderrData || 'No valid output from enrichment engine'
              });
            }
          } catch (err: any) {
            sendEvent('error', { message: err.message || 'Failed to parse enrichment output' });
          } finally {
            controller.close();
          }
        });
      }
    });

    return new Response(stream, {
      headers: {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache, no-transform',
        'Connection': 'keep-alive'
      }
    });

  } catch (error: any) {
    console.error('Error in enrich API:', error);
    return new Response(JSON.stringify({ error: error.message }), { status: 500 });
  }
}
