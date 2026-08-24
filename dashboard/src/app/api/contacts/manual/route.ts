import { NextResponse } from 'next/server';
import { getDb } from '@/app/lib/db';
import { spawn } from 'child_process';
import path from 'path';
import fs from 'fs';

function normalizeCompany(name: string): string {
  if (!name) return '';
  let clean = name.replace(/[\(\)\,\.\-\_]/g, ' ');
  clean = clean.replace(/\b(pvt|ltd|limited|inc|llc|corp|corporation|private|group|services|solutions|technologies|technology|india|foundation|international)\b/gi, '');
  return clean.replace(/\s+/g, ' ').trim().toLowerCase();
}

export async function POST(request: Request) {
  try {
    const { companyName, linkedinUrl, email } = await request.json();

    if (!companyName || !linkedinUrl) {
      return NextResponse.json({ error: "Company name and LinkedIn URL are required" }, { status: 400 });
    }

    const db = await getDb();
    if (!db) {
      return NextResponse.json({ error: "Database not connected" }, { status: 500 });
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

    const scriptPath = path.join(rootDir, 'scrape_linkedin_profile.py');

    console.log(`Running profile scraper for: ${linkedinUrl}`);

    // 2. Spawn python scraper
    const scrapeResult = await new Promise<any>((resolve) => {
      const child = spawn(pythonExe, [scriptPath, '--url', linkedinUrl], { cwd: rootDir });
      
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
            resolve({ success: false, error: "Failed to parse scraper output JSON" });
          }
        } else {
          resolve({ success: false, error: stderr.trim() || `Scraper process exited with code ${code}` });
        }
      });
    });

    // 3. Resolve profile details (Scraped vs Placeholders)
    let firstName = "HR";
    let lastName = "Recruiter";
    let occupation = "HR Recruiter";
    let scrapeWarning = "";

    if (scrapeResult && scrapeResult.success) {
      firstName = scrapeResult.firstName || "HR";
      lastName = scrapeResult.lastName || "Recruiter";
      occupation = scrapeResult.occupation || "HR Recruiter";
      console.log(`Successfully scraped recruiter: ${firstName} ${lastName}`);
    } else {
      scrapeWarning = scrapeResult?.error || "Profile scraper failed. Added recruiter with default placeholders.";
      console.warn(`Scraper failed: ${scrapeWarning}`);
    }

    const normalizedCompany = normalizeCompany(companyName);

    // 4. Save to hr_contacts collection
    const recruiterDoc = {
      firstName,
      lastName,
      company_name: companyName,
      normalized_company: normalizedCompany,
      proEmail: email || "",
      linkedinEmail: email || "",
      linkedinUrl: linkedinUrl,
      job_title: occupation,
      occupation: occupation,
      status: "HR_SCANNED",
      tags: ["MANUAL_ADD", "HR_SCANNED"],
      updated_at: new Date()
    };

    const insertRes = await db.collection('hr_contacts').insertOne(recruiterDoc);

    // 5. Log activity
    await db.collection('activity_logs').insertOne({
      type: "CONTACT_ADDED",
      title: `Recruiter Added: ${firstName} ${lastName}`,
      description: `Manually added HR recruiter at ${companyName}. LinkedIn: ${linkedinUrl}`,
      metadata: {
        company: companyName,
        recruiterName: `${firstName} ${lastName}`,
        linkedinUrl,
        scraped: !!(scrapeResult && scrapeResult.success)
      },
      color: "emerald",
      timestamp: new Date(),
      date_str: new Date().toISOString().split('T')[0]
    });

    return NextResponse.json({
      success: true,
      message: scrapeResult && scrapeResult.success 
        ? "Recruiter added and scraped successfully!" 
        : "Recruiter added with default placeholders (Scrape failed)",
      warning: scrapeWarning,
      contact: {
        _id: insertRes.insertedId.toString(),
        ...recruiterDoc
      }
    });
  } catch (error: any) {
    console.error("Error manually adding recruiter contact:", error);
    return NextResponse.json({ error: error.message || "Failed to add recruiter contact" }, { status: 500 });
  }
}
