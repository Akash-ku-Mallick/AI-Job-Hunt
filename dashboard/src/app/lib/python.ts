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

/**
 * Runs a project Python script and returns the last JSON object it printed on stdout.
 * Rejects on timeout, non-zero exit, or when no JSON was printed.
 */
export function runPythonJson<T = any>(args: string[], timeoutMs = 90_000): Promise<T> {
  return new Promise((resolve, reject) => {
    const child = spawn(resolvePythonCmd(), ['-u', ...args], {
      cwd: projectRoot,
      env: { ...process.env, PYTHONIOENCODING: 'utf8' },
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
