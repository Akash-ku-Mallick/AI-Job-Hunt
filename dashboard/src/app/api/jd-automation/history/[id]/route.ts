import { requireAuth } from '@/app/lib/auth';
import { NextResponse } from 'next/server';
import { getDb } from '@/app/lib/db';
import { attachThreadsToJobs } from '@/app/lib/emailThreads';
import { ObjectId } from 'mongodb';
import path from 'path';
import fs from 'fs';

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const authCheck = await requireAuth(request);
  if (authCheck.errorResponse) return authCheck.errorResponse;

  try {
    const { id: rawId } = await params;
    const id = decodeURIComponent(rawId);
    const { user: authUser } = authCheck;
    const db = await getDb();
    let jobRecord: any = null;

    if (db) {
      try {
        const orConditions: any[] = [];
        if (ObjectId.isValid(id)) {
          orConditions.push({ _id: new ObjectId(id) });
        }
        orConditions.push({ _id: id });
        orConditions.push({ id });
        orConditions.push({ ReferenceURL: id });
        orConditions.push({ url: id });

        const baseQuery: any = { $or: orConditions };
        if (authUser?.userId && ObjectId.isValid(authUser.userId)) {
          // Allow match either owned by user or shared without userId
          const userObjId = new ObjectId(authUser.userId);
          const userQuery = {
            $and: [
              baseQuery,
              { $or: [{ userId: userObjId }, { userId: { $exists: false } }] }
            ]
          };
          jobRecord = await db.collection('jobs').findOne(userQuery);
        }

        if (!jobRecord) {
          jobRecord = await db.collection('jobs').findOne(baseQuery);
        }

        if (jobRecord) {
          const userObjId = authUser?.userId && ObjectId.isValid(authUser.userId) ? new ObjectId(authUser.userId) : undefined;
          const [enriched] = await attachThreadsToJobs(db, userObjId, [jobRecord]);
          jobRecord = enriched || jobRecord;
          jobRecord._id = String(jobRecord._id);

          // Provide alternate contacts at the same company for failed-thread retry CTAs
          if (jobRecord.Company) {
            const esc = String(jobRecord.Company).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
            const contacts = await db.collection('hr_contacts')
              .find({ company_name: { $regex: esc, $options: 'i' } }, { projection: { firstName: 1, lastName: 1, job_title: 1, proEmail: 1, linkedinEmail: 1, emails: 1, linkedinUrl: 1, emailLabel: 1 } })
              .limit(10)
              .toArray();
            jobRecord.alternateContacts = contacts.map((c: any) => ({
              _id: String(c._id),
              name: [c.firstName, c.lastName].filter(Boolean).join(' ') || 'HR Contact',
              title: c.job_title || '',
              email: c.proEmail || c.linkedinEmail || c.emails?.[0]?.email || '',
              emailLabel: c.emailLabel || c.emails?.[0]?.validationStatus || 'untested',
              linkedinUrl: c.linkedinUrl || '',
            })).filter((c: any) => c.email || c.linkedinUrl);
          }
        }
      } catch (e) {
        console.warn('Mongo findOne error in jd-automation history [id]:', e);
      }
    }

    // Fallback to frontend_jobs.json if not found in Mongo
    if (!jobRecord) {
      const rootDir = path.join(process.cwd(), '..');
      const jsonPath = path.join(rootDir, 'frontend_jobs.json');
      if (fs.existsSync(jsonPath)) {
        try {
          const fileData = fs.readFileSync(jsonPath, 'utf-8');
          const records = JSON.parse(fileData);
          if (Array.isArray(records)) {
            jobRecord = records.find(
              (item: any) =>
                String(item._id) === String(id) ||
                String(item.id) === String(id) ||
                item.ReferenceURL === id ||
                item.url === id
            );
          }
        } catch (e) {
          console.warn('JSON fallback lookup failed:', e);
        }
      }
    }

    if (!jobRecord) {
      return NextResponse.json({ error: 'Job record not found.' }, { status: 404 });
    }

    return NextResponse.json({
      success: true,
      job: jobRecord,
    });
  } catch (error) {
    console.error('Error fetching JD history record:', error);
    return NextResponse.json(
      { error: 'Internal Server Error' },
      { status: 500 }
    );
  }
}
