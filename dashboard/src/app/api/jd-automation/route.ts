import { requireAuth } from '@/app/lib/auth';
import { NextResponse } from 'next/server';
import { spawn } from 'child_process';
import path from 'path';
import fs from 'fs';

export async function POST(request: Request) {
  const authCheck = await requireAuth(request);
  if (authCheck.errorResponse) return authCheck.errorResponse;

  try {
    const { url, text, mode = 'fast' } = await request.json();
    const userId = authCheck.user?.userId;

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
    if (url) {
      args.push('--url', url);
    }
    if (!text && !url) {
      return NextResponse.json({ error: 'Either url or text is required.' }, { status: 400 });
    }

    if (userId) {
      args.push('--user-id', userId);
    }

    if (mode === 'fast') {
      args.push('--fast');
    }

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
      stderrData += data.toString();
    });

    const result = await new Promise<{ code: number | null }>((resolve) => {
      child.on('close', (code) => {
        resolve({ code });
      });
    });

    if (result.code !== 0) {
      try {
        const jsonStart = stdoutData.indexOf('{');
        const jsonEnd = stdoutData.lastIndexOf('}');
        if (jsonStart !== -1 && jsonEnd !== -1) {
          const jsonString = stdoutData.substring(jsonStart, jsonEnd + 1);
          const parsedData = JSON.parse(jsonString);
          return NextResponse.json(parsedData);
        }
      } catch (e) {}

      console.error('Python parser error:', stderrData);
      return NextResponse.json({ 
        error: 'Failed to run python parser script.', 
        details: stderrData || 'Exit code ' + result.code 
      }, { status: 500 });
    }

    try {
      const jsonStart = stdoutData.indexOf('{');
      const jsonEnd = stdoutData.lastIndexOf('}');
      if (jsonStart === -1 || jsonEnd === -1) {
        throw new Error('No JSON output found on stdout');
      }
      const jsonString = stdoutData.substring(jsonStart, jsonEnd + 1);
      const parsedData = JSON.parse(jsonString);
      return NextResponse.json(parsedData);
    } catch (e: any) {
      console.error('Error parsing stdout from script:', stdoutData, e);
      return NextResponse.json({ 
        error: 'Invalid JSON output from parser script.', 
        stdout: stdoutData,
        details: e.message 
      }, { status: 500 });
    }

  } catch (error: any) {
    console.error('Error in jd-automation API:', error);
    return NextResponse.json({ error: error.message || 'An error occurred.' }, { status: 500 });
  }
}
