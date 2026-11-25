import { requireAuth } from '@/app/lib/auth';
import { NextResponse } from 'next/server';
import { spawn } from 'child_process';
import path from 'path';
import fs from 'fs';

const projectRoot = path.join(process.cwd(), '..');

export async function POST(request: Request) {
  const authCheck = await requireAuth(request);
  if (authCheck.errorResponse) return authCheck.errorResponse;

  return new Promise<NextResponse>((resolve) => {
    try {
      const venvPythonWin = path.join(projectRoot, 'venv', 'Scripts', 'python.exe');
      const venvPythonPosix = path.join(projectRoot, 'venv', 'bin', 'python');
      let pythonCmd = 'python';
      if (fs.existsSync(venvPythonWin)) {
        pythonCmd = venvPythonWin;
      } else if (fs.existsSync(venvPythonPosix)) {
        pythonCmd = venvPythonPosix;
      }

      const args = ['-u', 'extract_profile.py'];
      const pythonProcess = spawn(pythonCmd, args, {
        cwd: projectRoot,
        env: { ...process.env, PYTHONIOENCODING: 'utf8' },
      });

      let stdoutData = '';
      let stderrData = '';

      pythonProcess.stdout.on('data', (data) => {
        stdoutData += data.toString();
      });

      pythonProcess.stderr.on('data', (data) => {
        stderrData += data.toString();
      });

      pythonProcess.on('close', (code) => {
        if (code !== 0) {
          console.error("Extraction failed:", stderrData);
          return resolve(NextResponse.json({ error: "Failed to extract profile" }, { status: 500 }));
        }

        try {
          // Find the JSON part in the stdout (in case there are other prints)
          const match = stdoutData.match(/\{[\s\S]*\}/);
          if (match) {
            const parsed = JSON.parse(match[0]);
            if (parsed.error) {
              return resolve(NextResponse.json({ error: parsed.error }, { status: 500 }));
            }
            return resolve(NextResponse.json(parsed));
          } else {
            return resolve(NextResponse.json({ error: "Invalid response from extraction script" }, { status: 500 }));
          }
        } catch (err) {
          console.error("JSON parsing error:", err, "Raw data:", stdoutData);
          return resolve(NextResponse.json({ error: "Failed to parse extraction results" }, { status: 500 }));
        }
      });
    } catch (error) {
      console.error("Spawn error:", error);
      resolve(NextResponse.json({ error: "Failed to start extraction process" }, { status: 500 }));
    }
  });
}
