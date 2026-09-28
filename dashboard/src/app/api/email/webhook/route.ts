import { NextResponse } from 'next/server';
import { spawn } from 'child_process';
import path from 'path';
import fs from 'fs';
import { getDb } from '@/app/lib/db';
import { timingSafeEqual } from 'crypto';

/**
 * Public endpoint for Gmail Pub/Sub push. When GMAIL_WEBHOOK_TOKEN is set, the push
 * subscription URL must carry it as ?token=... (or the x-webhook-token header).
 */
function webhookTokenValid(request: Request): boolean {
  const expected = process.env.GMAIL_WEBHOOK_TOKEN;
  if (!expected) return true;
  const provided =
    new URL(request.url).searchParams.get('token') || request.headers.get('x-webhook-token') || '';
  const a = Buffer.from(expected);
  const b = Buffer.from(provided);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function POST(request: Request) {
  if (!webhookTokenValid(request)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const body = await request.json();
    console.log("Received Gmail Pub/Sub webhook payload:", JSON.stringify(body));

    let emailAddress = "";
    let historyId = "";

    // 1. Decode Google Pub/Sub message data
    if (body?.message?.data) {
      try {
        const decoded = Buffer.from(body.message.data, 'base64').toString('utf-8');
        const dataJson = JSON.parse(decoded);
        emailAddress = dataJson.emailAddress || "";
        historyId = dataJson.historyId || "";
        console.log(`Pub/Sub notification for email: ${emailAddress}, historyId: ${historyId}`);
      } catch (err) {
        console.warn("Could not parse base64 Pub/Sub payload data:", err);
      }
    }

    // 2. Trigger the Python email watcher poll script asynchronously
    const workspaceRoot = path.join(process.cwd(), '..');
    const pythonExe = path.join(workspaceRoot, 'venv', 'Scripts', 'python.exe');
    const scriptPath = path.join(workspaceRoot, 'email_watcher.py');

    if (fs.existsSync(pythonExe) && fs.existsSync(scriptPath)) {
      console.log(`Spawning python process: ${pythonExe} ${scriptPath} --poll`);
      
      const child = spawn(pythonExe, [scriptPath, '--poll'], {
        cwd: workspaceRoot,
        detached: true,
        stdio: 'ignore'
      });
      
      child.unref(); // Allow the parent process to exit independently
    } else {
      console.warn("Python executable or email_watcher.py not found at: ", { pythonExe, scriptPath });
    }

    // 3. Log the webhook trigger in MongoDB
    try {
      const db = await getDb();
      if (db) {
        await db.collection('activity_logs').insertOne({
          type: "WEBHOOK_TRIGGERED",
          title: "Gmail Webhook Push Notification",
          description: `Received Gmail Pub/Sub push update for ${emailAddress || 'configured inbox'} (History ID: ${historyId || 'N/A'})`,
          metadata: {
            emailAddress,
            historyId,
            payload: body
          },
          color: "blue",
          timestamp: new Date(),
          date_str: new Date().toISOString().split('T')[0]
        });
      }
    } catch (dbErr) {
      console.error("Error logging webhook activity:", dbErr);
    }

    return NextResponse.json({ success: true, message: "Poll triggered" });
  } catch (error: any) {
    console.error("Webhook processing error:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
