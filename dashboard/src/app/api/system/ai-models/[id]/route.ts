import { NextResponse } from 'next/server';
import { requireAdmin, requireAuth, unauthorizedResponse } from '@/app/lib/auth';
import { getDb } from '@/app/lib/db';
import {
  AI_MODELS_COLLECTION,
  deleteAiModelRecord,
  ensureAiModelsSeeded,
  updateAiModelRecord,
} from '@/app/lib/aiModels';

export const dynamic = 'force-dynamic';

/** Authenticated users can fetch a single available AI model by id. */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAuth(request);
  if (auth.errorResponse || !auth.user) return auth.errorResponse ?? unauthorizedResponse();

  try {
    const { id } = await params;
    const targetId = decodeURIComponent(id).trim();
    const db = await getDb();
    if (!db) return NextResponse.json({ error: 'Database unavailable' }, { status: 503 });
    await ensureAiModelsSeeded(db);

    const model = await db
      .collection(AI_MODELS_COLLECTION)
      .findOne({ id: targetId, available: { $ne: false } }, { projection: { _id: 0 } });
    if (!model) return NextResponse.json({ error: 'AI model not found' }, { status: 404 });
    return NextResponse.json({ model });
  } catch (err: unknown) {
    console.error('AI model item GET failed:', err);
    return NextResponse.json({ error: 'Failed to fetch AI model' }, { status: 500 });
  }
}

/** Admin only: update one AI model by id. */
export async function PUT(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { user: actor, errorResponse } = await requireAdmin(request);
  if (errorResponse || !actor) return errorResponse!;

  try {
    const { id } = await params;
    const targetId = decodeURIComponent(id).trim();
    const db = await getDb();
    if (!db) return NextResponse.json({ error: 'Database unavailable' }, { status: 503 });

    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const res = await updateAiModelRecord(db, targetId, body, actor, request);
    return NextResponse.json(res.body, { status: res.status });
  } catch (err: unknown) {
    console.error('AI model item PUT failed:', err);
    return NextResponse.json({ error: 'Failed to update AI model' }, { status: 500 });
  }
}

/** Admin only: delete one AI model by id. */
export async function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { user: actor, errorResponse } = await requireAdmin(request);
  if (errorResponse || !actor) return errorResponse!;

  try {
    const { id } = await params;
    const targetId = decodeURIComponent(id).trim();
    const db = await getDb();
    if (!db) return NextResponse.json({ error: 'Database unavailable' }, { status: 503 });

    const res = await deleteAiModelRecord(db, targetId, actor, request);
    return NextResponse.json(res.body, { status: res.status });
  } catch (err: unknown) {
    console.error('AI model item DELETE failed:', err);
    return NextResponse.json({ error: 'Failed to delete AI model' }, { status: 500 });
  }
}
