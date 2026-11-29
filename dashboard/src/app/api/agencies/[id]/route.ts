import { NextResponse } from 'next/server';
import { ObjectId } from 'mongodb';
import { requireAuth, unauthorizedResponse } from '@/app/lib/auth';
import { getDb } from '@/app/lib/db';
import { buildDefaultFooter } from '@/lib/agencies/constants';
import {
  AGENCIES_COLLECTION,
  AGENCY_NOTES_COLLECTION,
  loadAgencyStaffAndThreads,
  serializeDoc,
} from '@/lib/agencies/server';

export const dynamic = 'force-dynamic';

const VALID_STATUSES = ['target', 'registered', 'outreach_active', 'interviewing', 'paused'];
const VALID_REG_STATUSES = ['NOT_STARTED', 'REGISTERED', 'CV_SUBMITTED'];

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth(request);
  if (auth.errorResponse || !auth.user) return auth.errorResponse ?? unauthorizedResponse();
  if (!ObjectId.isValid(auth.user.userId)) return unauthorizedResponse();

  const { id } = await params;
  if (!ObjectId.isValid(id)) return NextResponse.json({ error: 'Invalid agency id' }, { status: 400 });

  try {
    const db = await getDb();
    if (!db) return NextResponse.json({ error: 'Database unavailable' }, { status: 503 });

    const userId = new ObjectId(auth.user.userId);
    const agencyId = new ObjectId(id);

    const [agency, notes, userDoc] = await Promise.all([
      db.collection(AGENCIES_COLLECTION).findOne({ _id: agencyId, userId }),
      db
        .collection(AGENCY_NOTES_COLLECTION)
        .find({ agencyId, userId })
        .sort({ pinned: -1, createdAt: -1 })
        .limit(150)
        .toArray(),
      db.collection('users').findOne(
        { _id: userId },
        { projection: { name: 1, email: 1, phone: 1, linkedin: 1, resume: 1, resumeContext: 1, emailConfig: 1 } }
      ),
    ]);

    if (!agency) return NextResponse.json({ error: 'Agency not found' }, { status: 404 });

    const { staff, threads, stats } = await loadAgencyStaffAndThreads(db, userId, agency);
    const resumeObj = userDoc?.resume as { originalName?: string; url?: string; publicId?: string } | undefined;
    const emailCfg = userDoc?.emailConfig as { email?: string; host?: string; testPassed?: boolean } | undefined;

    return NextResponse.json({
      agency: serializeDoc({ ...agency, stats }),
      staff,
      threads: serializeDoc(threads),
      notes: serializeDoc(notes),
      userContext: {
        name: String(userDoc?.name || ''),
        linkedin: String(userDoc?.linkedin || ''),
        phone: String(userDoc?.phone || ''),
        hasResume: Boolean(resumeObj?.publicId || resumeObj?.url),
        resumeName: resumeObj?.originalName || 'Master_Resume.pdf',
        hasResumeKnowledgeBase: Boolean(String(userDoc?.resumeContext || '').trim()),
        senderEmail: String(emailCfg?.email || ''),
        smtpConfigured: Boolean(emailCfg?.email && emailCfg?.host),
        defaultFooter:
          typeof agency.defaultFooter === 'string' && agency.defaultFooter.trim()
            ? agency.defaultFooter
            : buildDefaultFooter({
                name: String(userDoc?.name || ''),
                linkedin: String(userDoc?.linkedin || ''),
                phone: String(userDoc?.phone || ''),
              }),
      },
    });
  } catch (error) {
    console.error('Error loading agency workspace:', error);
    return NextResponse.json({ error: 'Failed to load agency workspace' }, { status: 500 });
  }
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth(request);
  if (auth.errorResponse || !auth.user) return auth.errorResponse ?? unauthorizedResponse();
  if (!ObjectId.isValid(auth.user.userId)) return unauthorizedResponse();

  const { id } = await params;
  if (!ObjectId.isValid(id)) return NextResponse.json({ error: 'Invalid agency id' }, { status: 400 });

  try {
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const db = await getDb();
    if (!db) return NextResponse.json({ error: 'Database unavailable' }, { status: 503 });

    const set: Record<string, unknown> = { updatedAt: new Date() };
    if (typeof body.name === 'string' && body.name.trim()) set.name = body.name.trim().slice(0, 120);
    if (typeof body.status === 'string' && VALID_STATUSES.includes(body.status)) set.status = body.status;
    if (typeof body.registrationStatus === 'string' && VALID_REG_STATUSES.includes(body.registrationStatus)) {
      set.registrationStatus = body.registrationStatus;
    }
    if (typeof body.priority === 'number' && Number.isFinite(body.priority)) {
      set.priority = Math.max(1, Math.min(99, Math.round(body.priority)));
    }
    for (const key of ['website', 'registerUrl', 'applyUrl', 'jobsUrl', 'linkedinSearchUrl', 'whatsapp', 'expectedCtc', 'strategyNote']) {
      if (typeof body[key] === 'string') set[key] = body[key].trim().slice(0, 1000);
    }
    for (const listKey of ['domains', 'generalEmails', 'locations', 'targetRoles']) {
      if (Array.isArray(body[listKey])) {
        set[listKey] = (body[listKey] as unknown[]).map((x) => String(x || '').trim()).filter(Boolean);
      }
    }
    if (typeof body.includeDefaultFooter === 'boolean') set.includeDefaultFooter = body.includeDefaultFooter;
    if (typeof body.defaultFooter === 'string') set.defaultFooter = body.defaultFooter.slice(0, 2000);

    const res = await db.collection(AGENCIES_COLLECTION).findOneAndUpdate(
      { _id: new ObjectId(id), userId: new ObjectId(auth.user.userId) },
      { $set: set },
      { returnDocument: 'after' }
    );
    if (!res) return NextResponse.json({ error: 'Agency not found' }, { status: 404 });

    return NextResponse.json({ success: true, agency: serializeDoc(res) });
  } catch (error) {
    console.error('Error updating agency:', error);
    return NextResponse.json({ error: 'Failed to update agency' }, { status: 500 });
  }
}

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth(request);
  if (auth.errorResponse || !auth.user) return auth.errorResponse ?? unauthorizedResponse();
  if (!ObjectId.isValid(auth.user.userId)) return unauthorizedResponse();

  const { id } = await params;
  if (!ObjectId.isValid(id)) return NextResponse.json({ error: 'Invalid agency id' }, { status: 400 });

  try {
    const db = await getDb();
    if (!db) return NextResponse.json({ error: 'Database unavailable' }, { status: 503 });

    const userId = new ObjectId(auth.user.userId);
    const agencyId = new ObjectId(id);
    const res = await db.collection(AGENCIES_COLLECTION).deleteOne({ _id: agencyId, userId });
    if (!res.deletedCount) return NextResponse.json({ error: 'Agency not found' }, { status: 404 });

    await db.collection(AGENCY_NOTES_COLLECTION).deleteMany({ agencyId, userId });
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Error deleting agency:', error);
    return NextResponse.json({ error: 'Failed to delete agency' }, { status: 500 });
  }
}
