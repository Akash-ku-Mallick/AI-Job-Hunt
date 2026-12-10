import type { Db } from 'mongodb';
import { getDb } from '@/app/lib/db';
import { logAdminAction } from '@/app/lib/adminAudit';
import { IUser } from '@/app/lib/models';
import {
  AiModelInfo,
  AiModelProvider,
  AiModelsCatalogResponse,
  DEFAULT_AI_MODELS,
} from '@/lib/aiModels';

export const AI_MODELS_COLLECTION = 'ai_models';

let indexEnsured = false;

function configuredProviders() {
  const groqKey = (process.env.GROQ_API_KEY || '').trim();
  const openRouterKey = (process.env.OPENROUTER_API_KEY || '').trim();
  const ollamaHost = (process.env.OLLAMA_HOST || '').trim();
  return {
    groq: Boolean(groqKey && groqKey.length > 20 && !groqKey.startsWith('your_')),
    openrouter: Boolean(openRouterKey && openRouterKey.length > 20 && !openRouterKey.startsWith('your_')),
    ollama: Boolean(ollamaHost || true),
  };
}

let seedSynced = false;

export async function ensureAiModelsSeeded(db: Db): Promise<void> {
  const coll = db.collection(AI_MODELS_COLLECTION);
  if (!indexEnsured) {
    indexEnsured = true;
    try {
      await coll.createIndex({ id: 1 }, { unique: true });
    } catch {
      indexEnsured = false;
    }
  }
  if (seedSynced) return;

  const now = new Date().toISOString();
  const ops = DEFAULT_AI_MODELS.map((m) => ({
    updateOne: {
      filter: { id: m.id },
      update: {
        $setOnInsert: { ...m, available: true, createdAt: now, updatedAt: now },
      },
      upsert: true,
    },
  }));
  if (ops.length > 0) {
    await coll.bulkWrite(ops, { ordered: false });
  }

  // Refresh legacy placeholder pricing on the initial Groq models when migrating from quota-only strings.
  const groqDefaults = DEFAULT_AI_MODELS.filter((m) => m.provider === 'groq');
  for (const gm of groqDefaults) {
    await coll.updateOne(
      { id: gm.id, pricing: 'Groq quota (~8k TPM)' },
      {
        $set: {
          badge: gm.badge,
          throughputTps: gm.throughputTps,
          pricing: gm.pricing,
          inputCostPer1M: gm.inputCostPer1M,
          outputCostPer1M: gm.outputCostPer1M,
          description: gm.description,
          sortOrder: gm.sortOrder,
          updatedAt: now,
        },
      }
    );
  }
  seedSynced = true;
}

export async function loadBackendAiModels(options: { includeUnavailable?: boolean } = {}): Promise<AiModelsCatalogResponse> {
  const providers = configuredProviders();
  const db = await getDb();

  let models: AiModelInfo[] = DEFAULT_AI_MODELS;
  let dbConnected = false;

  if (db) {
    dbConnected = true;
    await ensureAiModelsSeeded(db);
    const filter = options.includeUnavailable ? {} : { available: { $ne: false } };
    const rows = await db
      .collection<AiModelInfo>(AI_MODELS_COLLECTION)
      .find(filter, { projection: { _id: 0 } })
      .sort({ sortOrder: 1, name: 1 })
      .toArray();
    models = rows;
  } else if (!options.includeUnavailable) {
    models = DEFAULT_AI_MODELS.filter((m) => m.available !== false);
  }

  const groqPool = models
    .filter((m) => m.provider === 'groq' && m.available !== false)
    .map((m) => m.id);
  const orRec = models
    .filter((m) => m.provider === 'openrouter' && m.available !== false && m.recommended)
    .map((m) => m.id);
  const orAll = models
    .filter((m) => m.provider === 'openrouter' && m.available !== false)
    .map((m) => m.id);
  const openrouterPool = orRec.length > 0 ? orRec : orAll;

  return {
    defaultModel: groqPool[0] || 'openai/gpt-oss-120b',
    defaultOpenRouterModel: openrouterPool[0] || 'openai/gpt-4o-mini',
    rotationPools: {
      groq: groqPool.length > 0 ? groqPool : ['openai/gpt-oss-120b', 'openai/gpt-oss-20b', 'qwen/qwen3.8-27b'],
      openrouter: openrouterPool.length > 0 ? openrouterPool : ['openai/gpt-4o-mini', 'meta-llama/llama-3.3-70b-instruct'],
    },
    providers,
    models,
    dbConnected,
  };
}

export function sanitizeModelPayload(
  raw: Record<string, unknown>,
  options: { requireIdAndName: boolean }
): { data?: Partial<AiModelInfo>; error?: string } {
  const out: Partial<AiModelInfo> = {};

  if (raw.id !== undefined) {
    const id = typeof raw.id === 'string' ? raw.id.trim() : '';
    if (!id || !/^[a-zA-Z0-9][a-zA-Z0-9._:/-]{0,119}$/.test(id)) {
      return { error: 'Model id must be 1-120 alphanumeric/._:/- characters.' };
    }
    out.id = id;
  } else if (options.requireIdAndName) {
    return { error: 'Model id is required.' };
  }

  if (raw.name !== undefined) {
    const name = typeof raw.name === 'string' ? raw.name.trim() : '';
    if (!name || name.length > 120) return { error: 'Model name must be a non-empty string (max 120 chars).' };
    out.name = name;
  } else if (options.requireIdAndName) {
    return { error: 'Model name is required.' };
  }

  if (raw.provider !== undefined) {
    const p = raw.provider;
    if (p !== 'groq' && p !== 'openrouter' && p !== 'ollama') {
      return { error: 'Provider must be groq, openrouter, or ollama.' };
    }
    out.provider = p as AiModelProvider;
  } else if (options.requireIdAndName) {
    return { error: 'Provider (groq | openrouter | ollama) is required.' };
  }

  if (raw.badge !== undefined) out.badge = String(raw.badge ?? '').trim().slice(0, 60);
  if (raw.pricing !== undefined) out.pricing = String(raw.pricing ?? '').trim().slice(0, 60);
  if (raw.description !== undefined) out.description = String(raw.description ?? '').trim().slice(0, 400);
  if (typeof raw.recommended === 'boolean') out.recommended = raw.recommended;
  if (typeof raw.available === 'boolean') out.available = raw.available;

  for (const numField of ['contextWindow', 'latencyMs', 'throughputTps', 'inputCostPer1M', 'outputCostPer1M', 'sortOrder'] as const) {
    if (raw[numField] === null) {
      out[numField] = null as never;
    } else if (raw[numField] !== undefined) {
      const n = Number(raw[numField]);
      if (!Number.isFinite(n) || n < 0) return { error: `${numField} must be a non-negative number.` };
      out[numField] = n as never;
    }
  }

  return { data: out };
}

export async function updateAiModelRecord(
  db: Db,
  targetId: string,
  rawBody: Record<string, unknown>,
  actor: IUser,
  request: Request
): Promise<{ status: number; body: Record<string, unknown> }> {
  await ensureAiModelsSeeded(db);
  const { data, error } = sanitizeModelPayload({ ...rawBody, id: undefined }, { requireIdAndName: false });
  if (error || !data) {
    return { status: 400, body: { error: error || 'Invalid update payload' } };
  }

  const before = await db.collection(AI_MODELS_COLLECTION).findOne({ id: targetId }, { projection: { _id: 0 } });
  if (!before) {
    return { status: 404, body: { error: `Model "${targetId}" not found` } };
  }

  const updated = await db
    .collection(AI_MODELS_COLLECTION)
    .findOneAndUpdate(
      { id: targetId },
      { $set: { ...data, updatedAt: new Date().toISOString() } },
      { projection: { _id: 0 }, returnDocument: 'after' }
    );

  await logAdminAction({
    actorUserId: actor._id!,
    actorEmail: actor.email,
    action: 'ai_model.update',
    details: { modelId: targetId, before, after: updated },
    ipAddress: request.headers.get('x-forwarded-for') || 'Unknown',
    userAgent: request.headers.get('user-agent') || 'Unknown',
  });

  return { status: 200, body: { success: true, model: updated } };
}

export async function deleteAiModelRecord(
  db: Db,
  targetId: string,
  actor: IUser,
  request: Request
): Promise<{ status: number; body: Record<string, unknown> }> {
  await ensureAiModelsSeeded(db);
  const existing = await db.collection(AI_MODELS_COLLECTION).findOne({ id: targetId }, { projection: { _id: 0 } });
  if (!existing) {
    return { status: 404, body: { error: `Model "${targetId}" not found` } };
  }

  await db.collection(AI_MODELS_COLLECTION).deleteOne({ id: targetId });
  await logAdminAction({
    actorUserId: actor._id!,
    actorEmail: actor.email,
    action: 'ai_model.delete',
    details: { modelId: targetId, deleted: existing },
    ipAddress: request.headers.get('x-forwarded-for') || 'Unknown',
    userAgent: request.headers.get('user-agent') || 'Unknown',
  });

  return { status: 200, body: { success: true, deletedId: targetId } };
}
