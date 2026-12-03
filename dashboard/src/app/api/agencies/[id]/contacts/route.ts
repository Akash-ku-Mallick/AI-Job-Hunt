import { NextResponse } from 'next/server';
import { ObjectId } from 'mongodb';
import { requireAuth, unauthorizedResponse } from '@/app/lib/auth';
import { getDb } from '@/app/lib/db';
import { runPythonJson } from '@/app/lib/python';
import { AGENCIES_COLLECTION, normalizeCompanyName } from '@/lib/agencies/server';

export const dynamic = 'force-dynamic';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

interface DiscoverResponse {
  success: boolean;
  discovered?: number;
  inserted?: number;
  updated?: number;
  sources?: Record<string, number>;
  error?: string;
}

export async function POST(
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
    const mode = String(body.mode || 'manual').trim().toLowerCase();
    const db = await getDb();
    if (!db) return NextResponse.json({ error: 'Database unavailable' }, { status: 503 });

    const userId = new ObjectId(auth.user.userId);
    const agencyId = new ObjectId(id);
    const agency = await db.collection(AGENCIES_COLLECTION).findOne({ _id: agencyId, userId });
    if (!agency) return NextResponse.json({ error: 'Agency not found' }, { status: 404 });

    if (mode === 'discover') {
      const domains = Array.isArray(agency.domains) ? (agency.domains as string[]) : [];
      const generalEmails = Array.isArray(agency.generalEmails) ? (agency.generalEmails as string[]) : [];
      const locations = Array.isArray(agency.locations) ? (agency.locations as string[]) : [];
      const allowPaid = body.allowPaid === true;

      const args = [
        '-m',
        'hr_finder.agencies',
        'discover',
        '--company',
        String(agency.name || ''),
        '--agency-id',
        id,
        '--user-id',
        auth.user.userId,
        '--max-reveals',
        String(Math.min(5, Math.max(0, Number(body.maxReveals) || 3))),
      ];
      if (domains.length > 0) args.push('--domains', ...domains);
      if (generalEmails.length > 0) args.push('--general-emails', ...generalEmails);
      if (locations.length > 0) args.push('--locations', ...locations);
      if (allowPaid) args.push('--allow-paid');

      const result = await runPythonJson<DiscoverResponse>(args, 120_000);
      if (!result.success) {
        return NextResponse.json({ error: result.error || 'Agency discovery failed' }, { status: 502 });
      }
      return NextResponse.json(result);
    }

    // Manual HR / staff addition (stored in shared hr_contacts linked to this agency)
    const nameRaw = String(body.name || '').trim();
    const parts = nameRaw ? nameRaw.split(/\s+/) : [];
    const firstName = String(body.firstName || parts[0] || '').trim().slice(0, 80);
    const lastName = String(body.lastName || parts.slice(1).join(' ') || '').trim().slice(0, 80);
    const email = String(body.email || '').trim().toLowerCase().slice(0, 254);
    const title = String(body.title || body.job_title || 'IT Recruitment Consultant').trim().slice(0, 120);
    const linkedinUrl = String(body.linkedinUrl || '').trim().slice(0, 400);
    const phone = String(body.phone || '').trim().slice(0, 60);
    const location = String(body.location || '').trim().slice(0, 160);
    const isGenericMailbox = body.isGenericMailbox === true;

    if (!firstName && !email) {
      return NextResponse.json({ error: 'Name or email address is required.' }, { status: 400 });
    }
    if (email && !EMAIL_RE.test(email)) {
      return NextResponse.json({ error: 'Enter a valid email address.' }, { status: 400 });
    }

    const companyName = String(agency.name || '');
    const normCompany = normalizeCompanyName(companyName);
    const now = new Date();

    const orClauses: Record<string, unknown>[] = [];
    if (email) {
      orClauses.push(
        { proEmail: email },
        { linkedinEmail: email },
        { 'emails.email': email }
      );
    }
    if (linkedinUrl) {
      orClauses.push({ linkedinUrl });
    }
    const existing = orClauses.length ? await db.collection('hr_contacts').findOne({ $or: orClauses }) : null;

    if (existing) {
      await db.collection('hr_contacts').updateOne(
        { _id: existing._id },
        {
          $set: {
            updated_at: now,
            prospectList: 'india-it-agencies',
            ...(firstName && !existing.firstName ? { firstName } : {}),
            ...(lastName && !existing.lastName ? { lastName } : {}),
            ...(title ? { job_title: title } : {}),
            ...(location ? { location } : {}),
            ...(phone ? { phone } : {}),
            ...(linkedinUrl ? { linkedinUrl } : {}),
            ...(email && !existing.proEmail ? { proEmail: email, emailLabel: 'user_added' } : {}),
          },
          $addToSet: {
            agencyIds: agencyId,
            tags: { $each: ['AGENCY_STAFF', 'MANUAL_ADDED'] },
          },
        }
      );
      return NextResponse.json({ success: true, mode: 'updated', contactId: String(existing._id) });
    }

    const doc = {
      firstName: firstName || 'Hiring',
      lastName: lastName || 'Team',
      company_name: companyName,
      normalized_company: normCompany,
      company_website: String(agency.website || ''),
      job_title: title,
      occupation: title,
      location,
      phone,
      linkedinUrl,
      proEmail: email || null,
      linkedinEmail: '',
      emailLabel: email ? 'user_added' : null,
      prospectList: 'india-it-agencies',
      isGenericMailbox,
      agencyIds: [agencyId],
      tags: ['AGENCY_STAFF', 'MANUAL_ADDED', 'SHARED_POOL'],
      status: 'HR_SCANNED',
      emails: email
        ? [
            {
              email,
              type: isGenericMailbox ? 'generic' : 'work',
              source: 'USER_PROVIDED',
              validationStatus: 'user_added',
              isPrimary: true,
              createdAt: now,
            },
          ]
        : [],
      contributors: [userId],
      created_at: now,
      updated_at: now,
    };
    const ins = await db.collection('hr_contacts').insertOne(doc);
    return NextResponse.json({ success: true, mode: 'inserted', contactId: String(ins.insertedId) }, { status: 201 });
  } catch (error) {
    console.error('Error adding/discovering agency staff:', error);
    return NextResponse.json({ error: 'Failed to process agency staff request' }, { status: 500 });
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
  const contactId = new URL(request.url).searchParams.get('contactId') || '';
  if (!ObjectId.isValid(id) || !ObjectId.isValid(contactId)) {
    return NextResponse.json({ error: 'Valid agency and contact ids are required.' }, { status: 400 });
  }

  try {
    const db = await getDb();
    if (!db) return NextResponse.json({ error: 'Database unavailable' }, { status: 503 });

    const agencyId = new ObjectId(id);
    const cId = new ObjectId(contactId);
    await db.collection('hr_contacts').updateOne(
      { _id: cId },
      { $pull: { agencyIds: agencyId } } as Record<string, unknown>
    );
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Error unlinking agency contact:', error);
    return NextResponse.json({ error: 'Failed to remove contact from agency' }, { status: 500 });
  }
}
