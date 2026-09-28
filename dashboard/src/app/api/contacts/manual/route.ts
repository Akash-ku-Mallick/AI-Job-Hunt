import { requireAuth } from '@/app/lib/auth';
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
  const authCheck = await requireAuth(request);
  if (authCheck.errorResponse) return authCheck.errorResponse;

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
    const authUser = await (await import('@/app/lib/auth')).getAuthUser(request);
    const { ObjectId } = await import('mongodb');

    const emailClean = (email || "").trim().toLowerCase();
    const newEmailItem: any = emailClean ? {
      email: emailClean,
      type: 'work',
      source: 'USER_PROVIDED',
      validationStatus: 'pending_validation',
      emailConfidence: 65,
      isPrimary: true,
      validVotes: 0,
      bounceReports: 0,
      addedBy: authUser ? { userId: new ObjectId(authUser.userId), userEmail: authUser.email } : undefined,
      createdAt: new Date()
    } : null;

    // Check if recruiter already exists in shared pool by linkedinUrl or email
    const existingRecruiter = await db.collection('hr_contacts').findOne({
      $or: [
        ...(linkedinUrl ? [{ linkedinUrl }] : []),
        ...(emailClean ? [
          { proEmail: { $regex: `^${emailClean}$`, $options: 'i' } },
          { linkedinEmail: { $regex: `^${emailClean}$`, $options: 'i' } },
          { "emails.email": { $regex: `^${emailClean}$`, $options: 'i' } }
        ] : []),
        ...(normalizedCompany && firstName && lastName ? [{
          normalized_company: normalizedCompany,
          firstName: { $regex: `^${firstName}$`, $options: 'i' },
          lastName: { $regex: `^${lastName}$`, $options: 'i' }
        }] : [])
      ]
    });

    let savedContactId: string;
    let finalDoc: any;

    if (existingRecruiter) {
      savedContactId = existingRecruiter._id.toString();
      const updates: any = {
        updated_at: new Date()
      };
      
      if (authUser) {
        updates.$addToSet = {
          contributors: new ObjectId(authUser.userId)
        };
      }

      // Add email if not present
      if (newEmailItem) {
        const existingEmails = existingRecruiter.emails || [];
        const hasEmail = existingEmails.some((e: any) => e.email.toLowerCase() === emailClean);
        if (!hasEmail) {
          if (!updates.$push) updates.$push = {};
          updates.$push.emails = newEmailItem;
          if (!existingRecruiter.proEmail) {
            updates.proEmail = emailClean;
          }
        }
      }

      await db.collection('hr_contacts').updateOne(
        { _id: existingRecruiter._id },
        {
          $set: {
            updated_at: new Date(),
            ...(newEmailItem && !existingRecruiter.proEmail ? { proEmail: emailClean } : {})
          },
          ...(authUser ? { $addToSet: { contributors: new ObjectId(authUser.userId) } } : {}),
          ...(newEmailItem && !(existingRecruiter.emails || []).some((e: any) => e.email.toLowerCase() === emailClean)
            ? { $push: { emails: newEmailItem } as any }
            : {})
        }
      );
      finalDoc = { ...existingRecruiter, ...updates };
    } else {
      // 4. Save new to shared hr_contacts collection
      const recruiterDoc = {
        firstName,
        lastName,
        company_name: companyName,
        normalized_company: normalizedCompany,
        proEmail: emailClean,
        linkedinEmail: emailClean,
        linkedinUrl: linkedinUrl,
        job_title: occupation,
        occupation: occupation,
        emails: newEmailItem ? [newEmailItem] : [],
        emailSource: emailClean ? "USER_PROVIDED" : "SYSTEM_PREDICTED",
        validationStatus: emailClean ? "pending_validation" : "deliverable",
        emailConfidence: emailClean ? 65 : 75,
        status: "HR_SCANNED",
        tags: ["MANUAL_ADD", "HR_SCANNED", "SHARED_POOL"],
        contributedBy: authUser ? {
          userId: new ObjectId(authUser.userId),
          userEmail: authUser.email
        } : undefined,
        contributors: authUser ? [new ObjectId(authUser.userId)] : [],
        feedbackMetrics: {
          validVotes: 0,
          invalidVotes: 0,
          bounceCount: 0
        },
        updated_at: new Date(),
        created_at: new Date()
      };

      const insertRes = await db.collection('hr_contacts').insertOne(recruiterDoc);
      savedContactId = insertRes.insertedId.toString();
      finalDoc = { _id: savedContactId, ...recruiterDoc };
    }

    // 5. Log activity
    await db.collection('activity_logs').insertOne({
      type: "CONTACT_ADDED",
      title: `Recruiter Added: ${firstName} ${lastName}`,
      description: `Added HR recruiter at ${companyName} to shared enrichment pool. LinkedIn: ${linkedinUrl}`,
      metadata: {
        contactId: savedContactId,
        company: companyName,
        recruiterName: `${firstName} ${lastName}`,
        linkedinUrl,
        email: emailClean,
        scraped: !!(scrapeResult && scrapeResult.success),
        isSharedPool: true
      },
      userId: authUser ? new ObjectId(authUser.userId) : undefined,
      color: "emerald",
      timestamp: new Date(),
      date_str: new Date().toISOString().split('T')[0]
    });

    return NextResponse.json({
      success: true,
      message: scrapeResult && scrapeResult.success 
        ? "Recruiter added and scraped successfully into shared pool!" 
        : "Recruiter added with default placeholders (Scrape failed)",
      warning: scrapeWarning,
      contact: finalDoc
    });
  } catch (error: any) {
    console.error("Error manually adding recruiter contact:", error);
    return NextResponse.json({ error: error.message || "Failed to add recruiter contact" }, { status: 500 });
  }
}
