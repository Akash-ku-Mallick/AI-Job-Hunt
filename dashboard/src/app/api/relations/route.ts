import { requireAuth } from '@/app/lib/auth';
import { NextResponse } from 'next/server';
import { getDb } from '@/app/lib/db';
import fs from 'fs';
import path from 'path';


// Honest email label: hr_finder's own label when stored, else derived from the recorded verification result.
function deriveEmailLabel(status?: string, isCatchAll?: boolean): string {
  if (status === 'deliverable' && !isCatchAll) return 'verified';
  if (status === 'catch_all' || isCatchAll) return 'unverifiable';
  if (status === 'undeliverable') return 'invalid';
  return 'untested';
}

// Throttle the frontend_jobs.json -> MongoDB sync so it runs at most once per
// 10 minutes instead of on every single GET (which was serializing dozens of
// blocking upserts into every page load / poll of this route).
const JOBS_SYNC_THROTTLE_MS = 10 * 60 * 1000;
let lastJobsSyncAt = 0;

function normalizeCompany(name: string): string {
  if (!name) return '';
  let clean = name.replace(/[\(\)\,\.\-\_]/g, ' ');
  clean = clean.replace(/\b(pvt|ltd|limited|inc|llc|corp|corporation|private|group|services|solutions|technologies|technology|india|foundation|international)\b/gi, '');
  return clean.replace(/\s+/g, ' ').trim().toLowerCase();
}

export async function GET(request: Request) {
  const authCheck = await requireAuth(request);
  if (authCheck.errorResponse) return authCheck.errorResponse;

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
    let rawContacts: any[] = [];
    let userInteractionsMap: Record<string, any> = {};

    // The Relations UI only reads Title/Company/Location/ReferenceURL/_id (and
    // normalized_company for server-side matching) - exclude large fields like
    // Description that aren't used here to shrink the payload (was 667-905 KB).
    const jobsProjection = {
      Description: 0
    };

    if (db) {
      // 1. Shared HR pool: Search across all contacts globally
      rawContacts = await db.collection('hr_contacts').find({}).toArray();
      mongoJobs = await db.collection('jobs').find(userFilter, { projection: jobsProjection }).toArray();

      // Load user interactions if authenticated
      if (authUser) {
        const { ObjectId } = await import('mongodb');
        const interactions = await db.collection('hr_user_interactions').find({
          userId: new ObjectId(authUser.userId)
        }).toArray();
        for (const inter of interactions) {
          userInteractionsMap[inter.contactId.toString()] = inter;
        }
      }

      // Sync frontend_jobs.json -> MongoDB, but throttled: this used to run
      // (and block) on every single GET of this route, serializing an
      // upsert per scraped job on every page load/poll.
      const now = Date.now();
      if (fileJobs.length > 0 && now - lastJobsSyncAt > JOBS_SYNC_THROTTLE_MS) {
        lastJobsSyncAt = now;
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
        mongoJobs = await db.collection('jobs').find(userFilter, { projection: jobsProjection }).toArray();
      }
    }

    // Prepare contacts with user interaction overlay & emails array
    const contacts = rawContacts.map((c) => {
      const cIdStr = c._id ? c._id.toString() : '';
      const inter = userInteractionsMap[cIdStr];

      let emails = Array.isArray(c.emails) ? [...c.emails] : [];
      if (emails.length === 0) {
        if (c.proEmail) {
          emails.push({
            email: c.proEmail,
            type: 'work',
            source: c.emailSource || (c.verificationStatus === 'deliverable' ? 'SMTP_VERIFIED' : 'SYSTEM_PREDICTED'),
            validationStatus: c.validationStatus || c.verificationStatus || undefined,
            emailConfidence: c.emailConfidence !== undefined ? c.emailConfidence : undefined,
            emailLabel: c.emailLabel || undefined,
            isCatchAll: !!c.isCatchAll,
            isPrimary: true,
            validVotes: c.feedbackMetrics?.validVotes || 0,
            bounceReports: c.feedbackMetrics?.bounceCount || 0,
            adminApproved: c.validationStatus === 'admin_approved'
          });
        }
        if (c.linkedinEmail && c.linkedinEmail !== c.proEmail) {
          emails.push({
            email: c.linkedinEmail,
            type: 'linkedin',
            source: 'SYSTEM_PREDICTED',
            validationStatus: undefined,
            emailConfidence: undefined,
            emailLabel: 'untested',
            isPrimary: !c.proEmail,
            validVotes: 0,
            bounceReports: 0
          });
        }
      }

      emails = emails.map((e: any) => ({
        ...e,
        emailLabel: e.emailLabel || deriveEmailLabel(e.validationStatus, e.isCatchAll),
      }));

      return {
        ...c,
        emails,
        emailSent: inter?.emailSent ? "Yes" : (inter ? "No" : (c.emailSent || "No")),
        lastEmailSentDate: inter?.lastEmailSentDate || (inter ? "" : (c.lastEmailSentDate || "")),
        myEmailFeedback: inter?.myEmailFeedback || {},
        unlinkedJobIds: inter?.unlinkedJobIds || c.unlinkedJobIds || []
      };
    });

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
      
      // Filter out contacts that have been manually unlinked from this job by this user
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
