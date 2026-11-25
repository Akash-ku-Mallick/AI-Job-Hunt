import { requireAuth, unauthorizedResponse } from '@/app/lib/auth';
import { NextResponse } from 'next/server';
import { ObjectId } from 'mongodb';
import { getDb } from '@/app/lib/db';
import { serializeSettings, validateSettings } from '@/app/lib/automation';

export async function GET(request: Request) {
  const authCheck = await requireAuth(request);
  if (authCheck.errorResponse || !authCheck.user) return authCheck.errorResponse ?? unauthorizedResponse();

  try {
    const db = await getDb();
    if (!db) return NextResponse.json({ error: 'Database not connected' }, { status: 503 });

    const userId = new ObjectId(authCheck.user.userId);
    const doc = await db.collection('automation_settings').findOne({ userId });
    return NextResponse.json({ settings: serializeSettings(doc) });
  } catch (error) {
    console.error('Error reading automation settings:', error);
    return NextResponse.json({ error: 'Failed to read automation settings' }, { status: 500 });
  }
}

export async function PUT(request: Request) {
  const authCheck = await requireAuth(request);
  if (authCheck.errorResponse || !authCheck.user) return authCheck.errorResponse ?? unauthorizedResponse();

  try {
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
    }

    const db = await getDb();
    if (!db) return NextResponse.json({ error: 'Database not connected' }, { status: 503 });

    const userId = new ObjectId(authCheck.user.userId);
    const coll = db.collection('automation_settings');
    const existing = await coll.findOne({ userId });
    const current = serializeSettings(existing);

    // Partial updates are merged over the stored settings; only editable fields survive validation.
    const candidate = {
      enabled: current.enabled,
      paused: current.paused,
      intervalMinutes: current.intervalMinutes,
      sources: current.sources,
      maxJobsPerRun: current.maxJobsPerRun,
      dailyEmailCap: current.dailyEmailCap,
      emailWriting: current.emailWriting,
      ...pick(body, ['enabled', 'paused', 'intervalMinutes', 'sources', 'maxJobsPerRun', 'dailyEmailCap', 'emailWriting']),
      activeHours: { ...current.activeHours, ...(isObj(body.activeHours) ? body.activeHours : {}) },
      autoSend: { ...current.autoSend, ...(isObj(body.autoSend) ? body.autoSend : {}) },
    };

    const result = validateSettings(candidate);
    if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 });
    const value = result.value;

    const now = new Date();
    const $set: Record<string, unknown> = { ...value, updatedAt: now };
    const becameEnabled = value.enabled && (!existing || existing.enabled !== true);
    const intervalChanged = !!existing && existing.intervalMinutes !== value.intervalMinutes;
    if (value.enabled && (becameEnabled || intervalChanged)) {
      $set.nextRunAt = now;
    }

    await coll.updateOne({ userId }, { $set, $setOnInsert: { userId } }, { upsert: true });
    const saved = await coll.findOne({ userId });
    return NextResponse.json({ success: true, settings: serializeSettings(saved) });
  } catch (error) {
    console.error('Error saving automation settings:', error);
    return NextResponse.json({ error: 'Failed to save automation settings' }, { status: 500 });
  }
}

function isObj(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === 'object' && !Array.isArray(v);
}

function pick(obj: Record<string, unknown>, keys: string[]) {
  const out: Record<string, unknown> = {};
  for (const k of keys) if (k in obj) out[k] = obj[k];
  return out;
}
