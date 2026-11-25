import { requireAuth } from '@/app/lib/auth';
import { NextResponse } from 'next/server';
import { spawn } from 'child_process';
import path from 'path';
import fs from 'fs';

function validateTemplate(subject: string, body: string): { valid: boolean; error?: string } {
  const checkBraces = (text: string) => {
    let open = 0;
    for (const char of text) {
      if (char === '{') open++;
      if (char === '}') open--;
      if (open < 0 || open > 1) return false;
    }
    return open === 0;
  };

  if (!checkBraces(subject) || !checkBraces(body)) {
    return { valid: false, error: "Mismatched or nested curly braces in template variables (e.g. '{variable}')" };
  }

  const getPlaceholders = (text: string) => {
    const matches = text.match(/\{[^}]+\}/g) || [];
    return matches.map(m => m.slice(1, -1).trim());
  };

  const allowedPlaceholders = ['firstName', 'company', 'title', 'jobRoleSentence'];
  const subjectPlaceholders = getPlaceholders(subject);
  const bodyPlaceholders = getPlaceholders(body);
  const allPlaceholders = [...subjectPlaceholders, ...bodyPlaceholders];

  for (const p of allPlaceholders) {
    if (!allowedPlaceholders.includes(p)) {
      return { 
        valid: false, 
        error: `Invalid template variable '{${p}}'. Supported variables are: ${allowedPlaceholders.map(v => `{${v}}`).join(', ')}` 
      };
    }
  }

  if (!bodyPlaceholders.includes('company')) {
    return { valid: false, error: "Template body must contain the '{company}' variable placeholder to customize the outreach company name." };
  }
  if (!bodyPlaceholders.includes('firstName')) {
    return { valid: false, error: "Template body must contain the '{firstName}' variable placeholder to address the recruiter." };
  }

  return { valid: true };
}

export async function POST(request: Request) {
  const authCheck = await requireAuth(request);
  if (authCheck.errorResponse) return authCheck.errorResponse;

  try {
    const { subject, body, prompt } = await request.json();

    if (!subject || !body || !prompt) {
      return NextResponse.json({ error: "Subject, Body, and Prompt are all required fields" }, { status: 400 });
    }

    // 1. Setup Python paths
    const rootDir = path.join(process.cwd(), '..');
    const venvPythonWin = path.join(rootDir, 'venv', 'Scripts', 'python.exe');
    const venvPythonPosix = path.join(rootDir, 'venv', 'bin', 'python');
    let pythonExe = 'python';
    if (fs.existsSync(venvPythonWin)) {
      pythonExe = venvPythonWin;
    } else if (fs.existsSync(venvPythonPosix)) {
      pythonExe = venvPythonPosix;
    }

    const scriptPath = path.join(rootDir, 'refine_template.py');

    console.log("Refining email template via AI...");

    // 2. Spawn python refiner
    const refineResult = await new Promise<any>((resolve) => {
      const child = spawn(pythonExe, [
        scriptPath, 
        '--subject', subject, 
        '--body', body, 
        '--prompt', prompt
      ], { cwd: rootDir });
      
      let stdout = "";
      let stderr = "";
      
      child.stdout.on('data', (data) => stdout += data.toString());
      child.stderr.on('data', (data) => stderr += data.toString());
      
      child.on('close', (code) => {
        if (code === 0) {
          try {
            const parsed = JSON.parse(stdout.trim());
            resolve(parsed);
          } catch (e) {
            resolve({ success: false, error: "Failed to parse refiner output JSON" });
          }
        } else {
          resolve({ success: false, error: stderr.trim() || `Refiner process exited with code ${code}` });
        }
      });
    });

    if (!refineResult || !refineResult.success) {
      return NextResponse.json({ error: refineResult?.error || "AI refinement failed" }, { status: 500 });
    }

    const refinedSubject = refineResult.subject || "";
    const refinedBody = refineResult.body || "";

    // 3. Run validation on output
    const validation = validateTemplate(refinedSubject, refinedBody);
    if (!validation.valid) {
      return NextResponse.json({ 
        error: `AI generated an invalid template: ${validation.error}. Please adjust your prompt and try again.` 
      }, { status: 422 });
    }

    return NextResponse.json({
      success: true,
      subject: refinedSubject,
      body: refinedBody
    });
  } catch (error: any) {
    console.error("Error refining template:", error);
    return NextResponse.json({ error: error.message || "Failed to refine template" }, { status: 500 });
  }
}
