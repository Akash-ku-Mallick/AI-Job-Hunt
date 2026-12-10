import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';

export const projectRoot = path.join(process.cwd(), '..');

/** Prefers the project venv, like the other Python-backed routes. */
export function resolvePythonCmd(): string {
  const venvPythonWin = path.join(projectRoot, 'venv', 'Scripts', 'python.exe');
  const venvPythonPosix = path.join(projectRoot, 'venv', 'bin', 'python');
  if (fs.existsSync(venvPythonWin)) return venvPythonWin;
  if (fs.existsSync(venvPythonPosix)) return venvPythonPosix;
  return 'python';
}

const SAFE_USER_ID_RE = /^[A-Za-z0-9_-]{1,64}$/;

export function extractUserIdFromArgs(args: string[]): string | undefined {
  for (let i = 0; i < args.length; i++) {
    let candidate = '';
    if (args[i] === '--user-id' && args[i + 1]) candidate = args[i + 1];
    else if (args[i].startsWith('--user-id=')) candidate = args[i].slice('--user-id='.length);
    if (candidate && SAFE_USER_ID_RE.test(candidate)) return candidate;
  }
  return undefined;
}

/**
 * Runs a project Python script and returns the last JSON object it printed on stdout.
 * Rejects on timeout, non-zero exit, or when no JSON was printed.
 */
export function runPythonJson<T = unknown>(
  args: string[],
  timeoutMs = 90_000,
  extraEnv?: Record<string, string>
): Promise<T> {
  return new Promise((resolve, reject) => {
    const uid = extraEnv?.JOB_HUNT_USER_ID || extractUserIdFromArgs(args);
    const child = spawn(resolvePythonCmd(), ['-u', ...args], {
      cwd: projectRoot,
      env: { ...process.env, PYTHONIOENCODING: 'utf8', ...extraEnv, ...(uid ? { JOB_HUNT_USER_ID: uid } : {}) },
    });
    let stdout = '';
    let stderr = '';
    const timer = setTimeout(() => {
      child.kill();
      reject(new Error(`Python script timed out after ${timeoutMs / 1000}s`));
    }, timeoutMs);

    child.stdout.on('data', (d) => (stdout += d.toString()));
    child.stderr.on('data', (d) => (stderr += d.toString()));
    child.on('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      const jsonLine = stdout.trim().split(/\r?\n/).reverse().find((l) => l.trim().startsWith('{'));
      if (code !== 0 || !jsonLine) {
        return reject(new Error(stderr.trim() || `Python script exited with code ${code}`));
      }
      try {
        resolve(JSON.parse(jsonLine));
      } catch {
        reject(new Error('Python script returned invalid JSON'));
      }
    });
  });
}
