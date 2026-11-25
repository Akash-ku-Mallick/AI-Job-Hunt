import { requireAuth } from '@/app/lib/auth';
import { NextResponse } from 'next/server';
import { spawn } from 'child_process';
import path from 'path';
import fs from 'fs';

export async function POST(request: Request) {
  const authCheck = await requireAuth(request);
  if (authCheck.errorResponse) return authCheck.errorResponse;

  try {
    const { jdText, jdUrl, refereeUrls, customPrompt } = await request.json();

    if (!jdText && !jdUrl) {
      return NextResponse.json({ error: 'Job description text or URL is required.' }, { status: 400 });
    }

    const rootDir = path.join(process.cwd(), '..');
    const scriptPath = path.join(rootDir, 'referral_analyzer.py');

    const venvPythonWin = path.join(rootDir, 'venv', 'Scripts', 'python.exe');
    const venvPythonPosix = path.join(rootDir, 'venv', 'bin', 'python');
    let pythonCmd = 'python';
    if (fs.existsSync(venvPythonWin)) {
      pythonCmd = venvPythonWin;
    } else if (fs.existsSync(venvPythonPosix)) {
      pythonCmd = venvPythonPosix;
    }

    const args = [scriptPath];
    if (jdText) args.push('--jd-text', jdText);
    if (jdUrl) args.push('--jd-url', jdUrl);
    if (refereeUrls && Array.isArray(refereeUrls) && refereeUrls.length > 0) {
      args.push('--referee-urls', refereeUrls.join(','));
    }
    if (customPrompt) args.push('--custom-prompt', customPrompt);

    const child = spawn(pythonCmd, args, {
      cwd: rootDir,
      env: { ...process.env, PYTHONIOENCODING: 'utf8' }
    });

    let stdoutData = '';
    let stderrData = '';

    child.stdout.on('data', (data) => {
      stdoutData += data.toString();
    });

    child.stderr.on('data', (data) => {
      stderrData += data.toString();
    });

    const result = await new Promise<{ code: number | null }>((resolve) => {
      child.on('close', (code) => {
        resolve({ code });
      });
    });

    if (result.code !== 0) {
      console.error('Python referral analyzer error:', stderrData);
      return NextResponse.json({
        error: 'Failed to run referral analyzer script.',
        details: stderrData || 'Exit code ' + result.code
      }, { status: 500 });
    }

    const jsonStart = stdoutData.indexOf('{');
    const jsonEnd = stdoutData.lastIndexOf('}');
    if (jsonStart === -1 || jsonEnd === -1) {
      throw new Error('No JSON output returned from script');
    }

    const jsonString = stdoutData.substring(jsonStart, jsonEnd + 1);
    const parsedData = JSON.parse(jsonString);
    return NextResponse.json(parsedData);

  } catch (error: any) {
    console.error('Error in referral analyze API:', error);
    return NextResponse.json({ error: error.message || 'An internal error occurred.' }, { status: 500 });
  }
}
