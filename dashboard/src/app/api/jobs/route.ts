import { NextResponse } from 'next/server';
import { getDb } from '@/app/lib/db';
import fs from 'fs';
import path from 'path';

const jobsFilePath = path.join(process.cwd(), '..', 'frontend_jobs.json');

function normalizeCompany(name: string): string {
  if (!name) return '';
  let clean = name.replace(/[\(\)\,\.\-\_]/g, ' ');
  clean = clean.replace(/\b(pvt|ltd|limited|inc|llc|corp|corporation|private|group|services|solutions|technologies|technology|india|foundation|international)\b/gi, '');
  return clean.replace(/\s+/g, ' ').trim().toLowerCase();
}

export async function GET() {
  try {
    let jobs: any[] = [];
    if (fs.existsSync(jobsFilePath)) {
      const data = fs.readFileSync(jobsFilePath, 'utf8');
      try {
        jobs = JSON.parse(data);
      } catch (e) {
        jobs = [];
      }
    }

    const db = await getDb();
    if (db) {
      const mongoJobs = await db.collection('jobs').find({}).toArray();
      if (mongoJobs.length > 0 && jobs.length === 0) {
        jobs = mongoJobs;
        fs.writeFileSync(jobsFilePath, JSON.stringify(jobs, null, 2), 'utf8');
      } else if (jobs.length > 0) {
        // Sync frontend_jobs.json -> MongoDB
        const jobsColl = db.collection('jobs');
        for (const j of jobs) {
          const company = j.Company || j.company || 'Unknown';
          const refUrl = j.ReferenceURL || j.url || j.Title || j.title || '';
          if (refUrl) {
            await jobsColl.updateOne(
              { ReferenceURL: refUrl },
              {
                $set: {
                  Title: j.Title || j.title || '',
                  Company: company,
                  normalized_company: normalizeCompany(company),
                  Location: j.Location || j.location || '',
                  ContactEmail: j.ContactEmail || j.contactEmail || '',
                  ReferenceURL: refUrl,
                  Description: j.Description || j.description || '',
                  Score: j.Score ?? j.score ?? 0,
                  Status: j.Status || j.status || 'Pending',
                  updated_at: new Date()
                }
              },
              { upsert: true }
            );
          }
        }
      }
    }

    return NextResponse.json(jobs);
  } catch (error) {
    console.error("Error reading jobs:", error);
    return NextResponse.json({ error: "Failed to read jobs" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const jobs = await request.json();
    fs.writeFileSync(jobsFilePath, JSON.stringify(jobs, null, 2), 'utf8');

    const db = await getDb();
    if (db && Array.isArray(jobs)) {
      const jobsColl = db.collection('jobs');
      for (const j of jobs) {
        const company = j.Company || j.company || 'Unknown';
        const refUrl = j.ReferenceURL || j.url || j.Title || j.title || '';
        if (refUrl) {
          await jobsColl.updateOne(
            { ReferenceURL: refUrl },
            {
              $set: {
                Title: j.Title || j.title || '',
                Company: company,
                normalized_company: normalizeCompany(company),
                Location: j.Location || j.location || '',
                ContactEmail: j.ContactEmail || j.contactEmail || '',
                ReferenceURL: refUrl,
                Description: j.Description || j.description || '',
                Score: j.Score ?? j.score ?? 0,
                Status: j.Status || j.status || 'Pending',
                updated_at: new Date()
              }
            },
            { upsert: true }
          );
        }
      }
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Error writing jobs:", error);
    return NextResponse.json({ error: "Failed to write jobs" }, { status: 500 });
  }
}
