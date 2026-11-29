import { NextResponse } from 'next/server';
import { ObjectId } from 'mongodb';
import { requireAuth, unauthorizedResponse } from '@/app/lib/auth';
import { getDb } from '@/app/lib/db';
import { AGENCIES_COLLECTION, AGENCY_NOTES_COLLECTION, serializeDoc } from '@/lib/agencies/server';

export const dynamic = 'force-dynamic';

const VALID_KINDS = ['note', 'milestone', 'call', 'portal'] as const;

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
    const content = String(body.content || '').trim().slice(0, 4000);
    const title = String(body.title || '').trim().slice(0, 140);
    if (!content && !title) {
      return NextResponse.json({ error: 'Note title or content is required.' }, { status: 400 });
    }

    const rawKind = String(body.kind || 'note').trim();
    const kind = (VALID_KINDS as readonly string[]).includes(rawKind) ? rawKind : 'note';

    const db = await getDb();
    if (!db) return NextResponse.json({ error: 'Database unavailable' }, { status: 503 });

    const userId = new ObjectId(auth.user.userId);
    const agencyId = new ObjectId(id);
    const owned = await db.collection(AGENCIES_COLLECTION).findOne({ _id: agencyId, userId }, { projection: { _id: 1 } });
    if (!owned) return NextResponse.json({ error: 'Agency not found' }, { status: 404 });

    const now = new Date();
    const doc = {
      agencyId,
      userId,
      kind,
      title: title || (kind === 'milestone' ? 'Milestone' : 'Progress Note'),
      content,
      pinned: Boolean(body.pinned),
      createdAt: now,
      updatedAt: now,
    };
    const ins = await db.collection(AGENCY_NOTES_COLLECTION).insertOne(doc);
    await db.collection(AGENCIES_COLLECTION).updateOne({ _id: agencyId }, { $set: { updatedAt: now } });

    return NextResponse.json({ success: true, note: serializeDoc({ ...doc, _id: ins.insertedId }) }, { status: 201 });
  } catch (error) {
    console.error('Error creating agency note:', error);
    return NextResponse.json({ error: 'Failed to save notebook entry' }, { status: 500 });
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
    const noteId = String(body.noteId || '');
    if (!ObjectId.isValid(noteId)) return NextResponse.json({ error: 'Valid noteId required' }, { status: 400 });

    const set: Record<string, unknown> = { updatedAt: new Date() };
    if (typeof body.pinned === 'boolean') set.pinned = body.pinned;
    if (typeof body.title === 'string') set.title = body.title.trim().slice(0, 140);
    if (typeof body.content === 'string') set.content = body.content.trim().slice(0, 4000);

    const db = await getDb();
    if (!db) return NextResponse.json({ error: 'Database unavailable' }, { status: 503 });

    const res = await db.collection(AGENCY_NOTES_COLLECTION).findOneAndUpdate(
      { _id: new ObjectId(noteId), agencyId: new ObjectId(id), userId: new ObjectId(auth.user.userId) },
      { $set: set },
      { returnDocument: 'after' }
    );
    if (!res) return NextResponse.json({ error: 'Note not found' }, { status: 404 });

    return NextResponse.json({ success: true, note: serializeDoc(res) });
  } catch (error) {
    console.error('Error updating agency note:', error);
    return NextResponse.json({ error: 'Failed to update note' }, { status: 500 });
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
  const noteId = new URL(request.url).searchParams.get('noteId') || '';
  if (!ObjectId.isValid(id) || !ObjectId.isValid(noteId)) {
    return NextResponse.json({ error: 'Valid agencyId and noteId required' }, { status: 400 });
  }

  try {
    const db = await getDb();
    if (!db) return NextResponse.json({ error: 'Database unavailable' }, { status: 503 });

    const res = await db.collection(AGENCY_NOTES_COLLECTION).deleteOne({
      _id: new ObjectId(noteId),
      agencyId: new ObjectId(id),
      userId: new ObjectId(auth.user.userId),
    });
    if (!res.deletedCount) return NextResponse.json({ error: 'Note not found' }, { status: 404 });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Error deleting agency note:', error);
    return NextResponse.json({ error: 'Failed to delete note' }, { status: 500 });
  }
}
