import { requireAuth } from '@/app/lib/auth';
import { NextResponse } from 'next/server';
import { exec } from 'child_process';
import path from 'path';
import fs from 'fs';
import { getDb } from '@/app/lib/db';

export async function POST(request: Request) {
  const authCheck = await requireAuth(request);
  if (authCheck.errorResponse) return authCheck.errorResponse;

  try {
    const formData = await request.formData();
    const file = formData.get('file') as File | null;

    const rootDir = path.join(process.cwd(), '..');
    const inputCsvPath = path.join(rootDir, 'Gurugram.csv');
    const tempUploadPath = path.join(rootDir, 'outputs', 'uploaded_hr.csv');

    // Create outputs directory if missing
    const outputsDir = path.join(rootDir, 'outputs');
    if (!fs.existsSync(outputsDir)) {
      fs.mkdirSync(outputsDir, { recursive: true });
    }

    let targetInputPath = inputCsvPath;
    let outputCsvPath = path.join(rootDir, 'outputs', 'Reformed_Gurugram.csv');

    if (file) {
      const buffer = Buffer.from(await file.arrayBuffer());
      fs.writeFileSync(tempUploadPath, buffer);
      targetInputPath = tempUploadPath;
      const originalName = file.name ? file.name.replace(/\.[^/.]+$/, '') : 'uploaded_hr';
      outputCsvPath = path.join(rootDir, 'outputs', `Reformed_${originalName}.csv`);
    }

    // Execute Python hr_pipeline.py with target input CSV path and output CSV path
    const venvPythonWin = path.join(rootDir, 'venv', 'Scripts', 'python.exe');
    const venvPythonPosix = path.join(rootDir, 'venv', 'bin', 'python');
    let venvPython = 'python';
    if (fs.existsSync(venvPythonWin)) {
      venvPython = venvPythonWin;
    } else if (fs.existsSync(venvPythonPosix)) {
      venvPython = venvPythonPosix;
    }

    const scriptPath = path.join(rootDir, 'hr_pipeline.py');
    const cmd = `"${venvPython}" "${scriptPath}" "${targetInputPath}" "${outputCsvPath}"`;

    await new Promise((resolve, reject) => {
      exec(cmd, { cwd: rootDir }, (error, stdout, stderr) => {
        if (error) {
          console.error("Pipeline Error:", stderr);
          reject(error);
        } else {
          console.log("Pipeline Output:", stdout);
          resolve(stdout);
        }
      });
    });

    // Also sync jobs to MongoDB
    const syncCmd = `"${venvPython}" "${path.join(rootDir, 'mongo_client.py')}"`;
    await new Promise((resolve) => {
      exec(syncCmd, { cwd: rootDir }, () => resolve(true));
    });

    // Fetch updated contacts from DB
    const db = await getDb();
    let contacts: any[] = [];
    if (db) {
      contacts = await db.collection('hr_contacts').find({}).limit(500).toArray();
    }

    return NextResponse.json({
      success: true,
      message: "Enrichment pipeline executed successfully!",
      outputCsvPath,
      contactsCount: contacts.length,
      contacts
    });
  } catch (error: any) {
    console.error("Error executing HR pipeline:", error);
    return NextResponse.json({ error: error.message || "Pipeline execution failed" }, { status: 500 });
  }
}
