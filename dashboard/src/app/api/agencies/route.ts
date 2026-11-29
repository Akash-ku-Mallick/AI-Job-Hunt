import { NextResponse } from 'next/server';
import { ObjectId } from 'mongodb';
import { requireAuth, unauthorizedResponse } from '@/app/lib/auth';
import { getDb } from '@/app/lib/db';
import { buildDefaultFooter } from '@/lib/agencies/constants';
import {
  AGENCIES_COLLECTION,
  buildNewAgencyDocument,
  ensureStarterAgencies,
  loadAgencyStaffAndThreads,
  serializeDoc,
} from '@/lib/agencies/server';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const auth = await requireAuth(request);
  if (auth.errorResponse || !auth.user) return auth.errorResponse ?? unauthorizedResponse();
  if (!ObjectId.isValid(auth.user.userId)) return unauthorizedResponse();

  try {
    const db = await getDb();
    if (!db) return NextResponse.json({ agencies: [], dbConnected: false });

    const userId = new ObjectId(auth.user.userId);
    await ensureStarterAgencies(db, userId);

    const docs = await db
      .collection(AGENCIES_COLLECTION)
      .find({ userId })
      .sort({ priority: 1, createdAt: 1 })
      .toArray();

    const enriched = await Promise.all(
      docs.map(async (agency) => {
        const { stats } = await loadAgencyStaffAndThreads(db, userId, agency);
        return serializeDoc({ ...agency, stats });
      })
    );

    return NextResponse.json({ agencies: enriched, dbConnected: true });
  } catch (error) {
    console.error('Error fetching agencies:', error);
    return NextResponse.json({ error: 'Failed to load agencies' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const auth = await requireAuth(request);
  if (auth.errorResponse || !auth.user) return auth.errorResponse ?? unauthorizedResponse();
  if (!ObjectId.isValid(auth.user.userId)) return unauthorizedResponse();

  try {
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const name = String(body.name || '').trim();
    if (!name) {
      return NextResponse.json({ error: 'Agency name is required.' }, { status: 400 });
    }

    const db = await getDb();
    if (!db) return NextResponse.json({ error: 'Database unavailable.' }, { status: 503 });

    const userId = new ObjectId(auth.user.userId);
    const user = await db.collection('users').findOne(
      { _id: userId },
      { projection: { name: 1, linkedin: 1, phone: 1 } }
    );
    const footer = buildDefaultFooter({
      name: typeof user?.name === 'string' ? user.name : undefined,
      linkedin: typeof user?.linkedin === 'string' ? user.linkedin : undefined,
      phone: typeof user?.phone === 'string' ? user.phone : undefined,
    });

    const doc = buildNewAgencyDocument(userId, body, footer);
    const duplicate = await db
      .collection(AGENCIES_COLLECTION)
      .findOne({ userId, slug: doc.slug }, { projection: { _id: 1, name: 1 } });
    if (duplicate) {
      return NextResponse.json(
        { error: `Agency "${String(duplicate.name || name)}" already exists in your list.` },
        { status: 409 }
      );
    }

    const insertRes = await db.collection(AGENCIES_COLLECTION).insertOne(doc);

    return NextResponse.json(
      {
        success: true,
        agency: serializeDoc({
          ...doc,
          _id: insertRes.insertedId,
          stats: {
            staffCount: 0,
            verifiedEmailCount: 0,
            emailsSentCount: 0,
            contactedStaffCount: 0,
            repliesCount: 0,
            notesCount: 0,
            lastActivityAt: null,
          },
        }),
      },
      { status: 201 }
    );
  } catch (error) {
    console.error('Error creating agency:', error);
    return NextResponse.json({ error: 'Failed to create agency' }, { status: 500 });
  }
}
