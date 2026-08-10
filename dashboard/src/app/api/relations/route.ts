import { NextResponse } from 'next/server';
import { getDb } from '@/app/lib/db';
import fs from 'fs';
import path from 'path';

function normalizeCompany(name: string): string {
  if (!name) return '';
  let clean = name.replace(/[\(\)\,\.\-\_]/g, ' ');
  clean = clean.replace(/\b(pvt|ltd|limited|inc|llc|corp|corporation|private|group|services|solutions|technologies|technology|india|foundation|international)\b/gi, '');
  return clean.replace(/\s+/g, ' ').trim().toLowerCase();
}

export async function GET() {
  try {
    const db = await getDb();

    let jobs: any[] = [];
    let contacts: any[] = [];

    if (db) {
      jobs = await db.collection('jobs').find({}).toArray();
      contacts = await db.collection('hr_contacts').find({}).toArray();
    } else {
      // Fallback from frontend_jobs.json
      const jobsPath = path.join(process.cwd(), '..', 'frontend_jobs.json');
      if (fs.existsSync(jobsPath)) {
        jobs = JSON.parse(fs.readFileSync(jobsPath, 'utf8'));
      }
    }

    // Map contacts by normalized company name
    const contactsByCompany: Record<string, any[]> = {};
    for (const c of contacts) {
      const nc = c.normalized_company || normalizeCompany(c.company_name);
      if (nc) {
        if (!contactsByCompany[nc]) {
          contactsByCompany[nc] = [];
        }
        contactsByCompany[nc].push(c);
      }
    }

    const relations = jobs.map((job) => {
      const company = job.Company || job.company || '';
      const nc = job.normalized_company || normalizeCompany(company);
      
      let matchedHrs: any[] = [];
      if (nc && contactsByCompany[nc]) {
        matchedHrs = contactsByCompany[nc];
      } else {
        // Partial token matching
        for (const [cNorm, hrList] of Object.entries(contactsByCompany)) {
          if (nc && cNorm && (nc.includes(cNorm) || cNorm.includes(nc)) && nc.length > 3 && cNorm.length > 3) {
            matchedHrs.push(...hrList);
          }
        }
      }

      return {
        job,
        matchedCount: matchedHrs.length,
        hrContacts: matchedHrs,
      };
    });

    return NextResponse.json({ relations, totalJobs: jobs.length, totalContacts: contacts.length });
  } catch (error: any) {
    console.error("Error generating relations:", error);
    return NextResponse.json({ error: error.message || "Failed to get relations" }, { status: 500 });
  }
}
