import { requireAuth } from '@/app/lib/auth';
import { NextResponse } from 'next/server';
import { getDb } from '@/app/lib/db';
import { spawn } from 'child_process';
import path from 'path';
import fs from 'fs';

function getBrowserActPath(): string {
  if (process.env.BROWSER_ACT_PATH && fs.existsSync(process.env.BROWSER_ACT_PATH)) {
    return process.env.BROWSER_ACT_PATH;
  }
  const userProfile = process.env.USERPROFILE || 'C:\\Users\\Akash';
  const defaultPath = path.join(userProfile, '.local', 'bin', 'browser-act.exe');
  if (fs.existsSync(defaultPath)) {
    return defaultPath;
  }
  return 'browser-act';
}

const DEFAULT_BROWSER_ID = 'direct_local_110831336662499548';

export async function GET(request: Request) {
  const authCheck = await requireAuth(request);
  if (authCheck.errorResponse) return authCheck.errorResponse;

  try {
    const { searchParams } = new URL(request.url);
    const portal_id = searchParams.get('portal_id');

    const db = await getDb();
    if (!db) {
      return NextResponse.json({ error: 'Database connection failed' }, { status: 500 });
    }

    let logDoc = null;
    let integrationDoc = null;

    if (portal_id) {
      logDoc = await db.collection('automation_logs').findOne({ portal_id });
      integrationDoc = await db.collection('user_integrations').findOne({ portal_id });
    }

    return NextResponse.json({
      success: true,
      browser_act_installed: fs.existsSync(getBrowserActPath()),
      browser_id: DEFAULT_BROWSER_ID,
      portal_id,
      log: logDoc,
      integration: integrationDoc
    });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const authCheck = await requireAuth(request);
  if (authCheck.errorResponse) return authCheck.errorResponse;

  try {
    const db = await getDb();
    if (!db) {
      return NextResponse.json({ error: 'Database connection failed' }, { status: 500 });
    }

    const body = await request.json();
    const { action, portal_id, url, provider = 'Google', email, username, notes } = body;

    if (!portal_id) {
      return NextResponse.json({ error: 'Missing required field: portal_id' }, { status: 400 });
    }

    const portalsColl = db.collection('portals');
    const integrationsColl = db.collection('user_integrations');
    const logsColl = db.collection('automation_logs');

    const portal = await portalsColl.findOne({ portal_id });
    const targetUrl = url || portal?.last_ats_url || portal?.url;
    const sessionName = `oauth_${portal_id}`;
    const browserActExe = getBrowserActPath();

    if (action === 'detect') {
      const projectRoot = path.join(process.cwd(), '..');
      const pythonExe = path.join(projectRoot, 'venv', 'Scripts', 'python.exe');
      const scriptPath = path.join(projectRoot, 'portal_signup_bot.py');

      return new Promise<Response>((resolve) => {
        const detectProc = spawn(pythonExe, [scriptPath, '--portal_id', portal_id, '--detect_oauth'], {
          cwd: projectRoot,
          windowsHide: true
        });

        let stdoutData = '';
        let stderrData = '';

        detectProc.stdout.on('data', (data) => {
          stdoutData += data.toString();
        });

        detectProc.stderr.on('data', (data) => {
          stderrData += data.toString();
        });

        detectProc.on('close', async () => {
          try {
            const lines = stdoutData.trim().split('\n');
            let jsonRes: any = null;
            for (let i = lines.length - 1; i >= 0; i--) {
              try {
                jsonRes = JSON.parse(lines[i]);
                if (jsonRes && typeof jsonRes === 'object') break;
              } catch (e) {}
            }

            if (jsonRes && jsonRes.success) {
              return resolve(NextResponse.json({
                success: true,
                portal_id,
                oauth_options: jsonRes.oauth_options || [],
                last_ats_url: jsonRes.last_ats_url || targetUrl,
                oauth_available: (jsonRes.oauth_options && jsonRes.oauth_options.length > 0)
              }));
            }

            const freshPortal = await portalsColl.findOne({ portal_id });
            return resolve(NextResponse.json({
              success: true,
              portal_id,
              oauth_options: freshPortal?.oauth_options || [],
              last_ats_url: freshPortal?.last_ats_url || targetUrl,
              oauth_available: Boolean(freshPortal?.oauth_available)
            }));
          } catch (parseErr: any) {
            return resolve(NextResponse.json({
              error: 'Failed to scan portal join page: ' + parseErr.message
            }, { status: 500 }));
          }
        });
      });
    }

    if (action === 'open') {
      if (!targetUrl) {
        return NextResponse.json({ error: 'No URL available for this portal' }, { status: 400 });
      }

      // 1. Log action in automation_logs
      const timeStr = new Date().toLocaleTimeString();
      await logsColl.updateOne(
        { portal_id },
        {
          $set: {
            portal_id,
            company_name: portal?.name || portal_id,
            status: 'RUNNING',
            updated_at: new Date()
          },
          $push: {
            logs: `[${timeStr}] 🌐 Launching Browser-Act headed browser session for OAuth sign-up (${targetUrl})...` as any
          }
        },
        { upsert: true }
      );

      // 2. Launch browser-act browser open in headed mode
      const proc = spawn(
        browserActExe,
        ['--session', sessionName, 'browser', 'open', DEFAULT_BROWSER_ID, targetUrl, '--headed', '--allow-restart-chrome'],
        {
          detached: true,
          windowsHide: false,
          stdio: 'ignore'
        }
      );
      proc.unref();

      await logsColl.updateOne(
        { portal_id },
        {
          $push: {
            logs: `[${new Date().toLocaleTimeString()}] 🚀 Browser-Act Chrome window opened. You can now complete OAuth sign-up with ${provider}.` as any
          }
        }
      );

      return NextResponse.json({
        success: true,
        message: `Browser-Act Chrome session opened for ${portal?.name || portal_id}.`,
        sessionName,
        targetUrl,
        provider
      });
    }

    if (action === 'record_oauth') {
      const now = new Date();
      const userEmail = email || 'akashkumarmallick@outlook.com';
      const userHandle = username || (userEmail.includes('@') ? userEmail.split('@')[0] : userEmail);
      const chosenProvider = provider || 'Google';

      const updateDoc: any = {
        portal_id,
        user_status: 'SIGNED_UP',
        auth_type: 'OAUTH',
        oauth_provider: chosenProvider,
        email_used: userEmail,
        username: userHandle,
        notes: notes || `Signed up via OAuth (${chosenProvider}) using Browser-Act on ${now.toLocaleDateString()} ${now.toLocaleTimeString()}.`,
        signed_up_at: now,
        updated_at: now
      };

      // Update user_integrations collection
      await integrationsColl.updateOne(
        { portal_id },
        { $set: updateDoc },
        { upsert: true }
      );

      // Update portals collection
      await portalsColl.updateOne(
        { portal_id },
        {
          $set: {
            user_status: 'SIGNED_UP',
            auth_type: 'OAUTH',
            oauth_provider: chosenProvider,
            updated_at: now
          }
        }
      );

      // Append success log
      const timeStr = now.toLocaleTimeString();
      await logsColl.updateOne(
        { portal_id },
        {
          $set: {
            status: 'SUCCESS',
            updated_at: now
          },
          $push: {
            logs: `[${timeStr}] ✅ Successfully recorded OAuth sign-up (${chosenProvider}) into database for candidate ${userEmail}.` as any
          }
        },
        { upsert: true }
      );

      // Clean up browser-act session in background
      try {
        const closeProc = spawn(browserActExe, ['session', 'close', sessionName], {
          detached: true,
          windowsHide: true,
          stdio: 'ignore'
        });
        closeProc.unref();
      } catch (e) {
        // Ignore session close error
      }

      return NextResponse.json({
        success: true,
        message: `Successfully recorded ${chosenProvider} OAuth registration for ${portal?.name || portal_id}.`,
        integration: updateDoc
      });
    }

    if (action === 'status') {
      const logDoc = await logsColl.findOne({ portal_id });
      const integrationDoc = await integrationsColl.findOne({ portal_id });
      return NextResponse.json({
        success: true,
        portal_id,
        log: logDoc,
        integration: integrationDoc
      });
    }

    if (action === 'close') {
      try {
        const closeProc = spawn(browserActExe, ['session', 'close', sessionName], {
          detached: true,
          windowsHide: true,
          stdio: 'ignore'
        });
        closeProc.unref();
      } catch (e) {
        // Ignore
      }
      return NextResponse.json({ success: true, message: `Session ${sessionName} closed.` });
    }

    return NextResponse.json({ error: `Invalid action: ${action}` }, { status: 400 });
  } catch (error: any) {
    console.error('Error in browser-act API:', error);
    return NextResponse.json({ error: 'Browser-Act error: ' + error.message }, { status: 500 });
  }
}
