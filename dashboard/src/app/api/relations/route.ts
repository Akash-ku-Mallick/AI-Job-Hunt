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

export async function GET(request: Request) {
  try {
    const db = await getDb();
    const authUser = await (await import('@/app/lib/auth')).getAuthUser(request);
    const userFilter = authUser ? { userId: new (await import('mongodb')).ObjectId(authUser.userId) } : {};

    // 1. Read frontend_jobs.json
    let fileJobs: any[] = [];
    const jobsPath = path.join(process.cwd(), '..', 'frontend_jobs.json');
    if (fs.existsSync(jobsPath)) {
      try {
        fileJobs = JSON.parse(fs.readFileSync(jobsPath, 'utf8'));
      } catch (e) {
        fileJobs = [];
      }
    }

    let mongoJobs: any[] = [];
    let contacts: any[] = [];

    if (db) {
      contacts = await db.collection('hr_contacts').find(userFilter).toArray();
      mongoJobs = await db.collection('jobs').find(userFilter).toArray();

      // If fileJobs exist, sync them to MongoDB
      if (fileJobs.length > 0) {
        const jobsColl = db.collection('jobs');
        for (const j of fileJobs) {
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
        mongoJobs = await db.collection('jobs').find({}).toArray();
      }
    }

    // Combine jobs source (prefer mongoJobs if available, else fileJobs)
    const jobs = mongoJobs.length > 0 ? mongoJobs : fileJobs;

    // Map contacts by normalized company name & company name
    const contactsByCompany: Record<string, any[]> = {};
    for (const c of contacts) {
      const nc = c.normalized_company || normalizeCompany(c.company_name || c.company || '');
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
        // Partial token / substring matching
        const seenIds = new Set<string>();
        for (const [cNorm, hrList] of Object.entries(contactsByCompany)) {
          if (nc && cNorm && (nc.includes(cNorm) || cNorm.includes(nc)) && nc.length > 3 && cNorm.length > 3) {
            for (const hr of hrList) {
              const key = hr._id ? hr._id.toString() : hr.linkedinEmail || hr.proEmail || hr.linkedinUrl;
              if (!seenIds.has(key)) {
                seenIds.add(key);
                matchedHrs.push(hr);
              }
            }
          }
        }
      }

      const jobIdStr = job._id ? job._id.toString() : '';
      const refUrl = job.ReferenceURL || job.url || '';
      
      // Filter out contacts that have been manually unlinked from this job
      matchedHrs = matchedHrs.filter(hr => {
        const unlinked = hr.unlinkedJobIds || [];
        return !unlinked.includes(jobIdStr) && !unlinked.includes(refUrl);
      });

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
