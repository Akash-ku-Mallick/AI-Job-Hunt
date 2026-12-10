import { NextResponse } from 'next/server';
import { requireAdmin, requireAuth, unauthorizedResponse } from '@/app/lib/auth';
import { logAdminAction } from '@/app/lib/adminAudit';
import { getDb } from '@/app/lib/db';
import {
  AI_MODELS_COLLECTION,
  deleteAiModelRecord,
  ensureAiModelsSeeded,
  loadBackendAiModels,
  sanitizeModelPayload,
  updateAiModelRecord,
} from '@/app/lib/aiModels';
import { AiModelInfo } from '@/lib/aiModels';

export const dynamic = 'force-dynamic';

/** All authenticated users can read available AI models from MongoDB. */
export async function GET(request: Request) {
  const auth = await requireAuth(request);
  if (auth.errorResponse || !auth.user) return auth.errorResponse ?? unauthorizedResponse();

  try {
    const sp = new URL(request.url).searchParams;
    const wantsAll = sp.get('includeAll') === '1';
    let includeUnavailable = false;
    if (wantsAll) {
      const adminCheck = await requireAdmin(request);
      includeUnavailable = !adminCheck.errorResponse;
    }

    const catalog = await loadBackendAiModels({ includeUnavailable });
    return NextResponse.json(catalog);
  } catch (err: unknown) {
    console.error('AI models GET failed:', err);
    return NextResponse.json({ error: 'Failed to load AI models catalog' }, { status: 500 });
  }
}

/** Admin only: add a new AI model to MongoDB `ai_models`. */
export async function POST(request: Request) {
  const { user: actor, errorResponse } = await requireAdmin(request);
  if (errorResponse || !actor) return errorResponse!;

  try {
    const db = await getDb();
    if (!db) return NextResponse.json({ error: 'Database unavailable' }, { status: 503 });
    await ensureAiModelsSeeded(db);

    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const { data, error } = sanitizeModelPayload(body, { requireIdAndName: true });
    if (error || !data || !data.id) {
      return NextResponse.json({ error: error || 'Invalid model payload' }, { status: 400 });
    }

    const exists = await db.collection(AI_MODELS_COLLECTION).findOne({ id: data.id });
    if (exists) {
      return NextResponse.json({ error: `Model "${data.id}" already exists. Use PUT to update.` }, { status: 409 });
    }

    const now = new Date().toISOString();
    const count = await db.collection(AI_MODELS_COLLECTION).countDocuments();
    const doc: AiModelInfo = {
      id: data.id,
      name: data.name!,
      provider: data.provider!,
      badge: data.badge || '',
      contextWindow: data.contextWindow ?? 128000,
      latencyMs: data.latencyMs ?? null,
      throughputTps: data.throughputTps ?? null,
      pricing: data.pricing || '',
      inputCostPer1M: data.inputCostPer1M ?? null,
      outputCostPer1M: data.outputCostPer1M ?? null,
      recommended: data.recommended ?? false,
      available: data.available ?? true,
      sortOrder: data.sortOrder ?? count + 1,
      description: data.description || '',
      createdAt: now,
      updatedAt: now,
    };

    await db.collection(AI_MODELS_COLLECTION).insertOne(doc as unknown as Record<string, unknown>);
    await logAdminAction({
      actorUserId: actor._id!,
      actorEmail: actor.email,
      action: 'ai_model.create',
      details: { modelId: doc.id, after: doc },
      ipAddress: request.headers.get('x-forwarded-for') || 'Unknown',
      userAgent: request.headers.get('user-agent') || 'Unknown',
    });

    return NextResponse.json({ success: true, model: doc }, { status: 201 });
  } catch (err: unknown) {
    console.error('AI model POST failed:', err);
    return NextResponse.json({ error: 'Failed to create AI model' }, { status: 500 });
  }
}

/** Admin only: update an existing AI model in MongoDB `ai_models`. */
export async function PUT(request: Request) {
  const { user: actor, errorResponse } = await requireAdmin(request);
  if (errorResponse || !actor) return errorResponse!;

  try {
    const db = await getDb();
    if (!db) return NextResponse.json({ error: 'Database unavailable' }, { status: 503 });

    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const targetId = typeof body.id === 'string' ? body.id.trim() : '';
    if (!targetId) {
      return NextResponse.json({ error: 'Model id is required in body for PUT.' }, { status: 400 });
    }

    const res = await updateAiModelRecord(db, targetId, body, actor, request);
    return NextResponse.json(res.body, { status: res.status });
  } catch (err: unknown) {
    console.error('AI model PUT failed:', err);
    return NextResponse.json({ error: 'Failed to update AI model' }, { status: 500 });
  }
}

/** Admin only: delete an AI model from MongoDB `ai_models`. */
export async function DELETE(request: Request) {
  const { user: actor, errorResponse } = await requireAdmin(request);
  if (errorResponse || !actor) return errorResponse!;

  try {
    const db = await getDb();
    if (!db) return NextResponse.json({ error: 'Database unavailable' }, { status: 503 });

    const sp = new URL(request.url).searchParams;
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const targetId = (sp.get('id') || (typeof body.id === 'string' ? body.id : '')).trim();
    if (!targetId) {
      return NextResponse.json({ error: 'Model id (?id=... or JSON body.id) is required.' }, { status: 400 });
    }

    const res = await deleteAiModelRecord(db, targetId, actor, request);
    return NextResponse.json(res.body, { status: res.status });
  } catch (err: unknown) {
    console.error('AI model DELETE failed:', err);
    return NextResponse.json({ error: 'Failed to delete AI model' }, { status: 500 });
  }
}
