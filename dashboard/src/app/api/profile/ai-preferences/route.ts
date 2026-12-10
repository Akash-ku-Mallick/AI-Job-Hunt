import { NextResponse } from 'next/server';
import { ObjectId } from 'mongodb';
import { requireAuth, unauthorizedResponse } from '@/app/lib/auth';
import { getDb } from '@/app/lib/db';
import { loadBackendAiModels } from '@/app/lib/aiModels';

export const dynamic = 'force-dynamic';

const DEFAULT_QUEUE = [
  'openai/gpt-oss-120b',
  'openai/gpt-4o-mini',
  'meta-llama/llama-3.3-70b-instruct',
  'llama3.2',
];

type OpenRouterCreditsState = {
  totalCredits: number | null;
  totalUsage: number | null;
  remaining: number | null;
  error?: string;
} | null;

let cachedOrCredits: { checkedAt: number; data: OpenRouterCreditsState } = { checkedAt: 0, data: null };
let inFlightOrCredits: Promise<OpenRouterCreditsState> | null = null;
let usageIndexEnsured = false;

async function fetchOpenRouterCredits(): Promise<OpenRouterCreditsState> {
  const key = (process.env.OPENROUTER_API_KEY || '').trim();
  if (!key || key.length <= 20 || key.startsWith('your_')) return null;

  if (Date.now() - cachedOrCredits.checkedAt < 60_000 && cachedOrCredits.data) {
    return cachedOrCredits.data;
  }
  if (inFlightOrCredits) return inFlightOrCredits;

  inFlightOrCredits = (async () => {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 3500);
      const res = await fetch('https://openrouter.ai/api/v1/credits', {
        headers: { Authorization: `Bearer ${key}` },
        signal: controller.signal,
      });
      clearTimeout(timer);
      if (!res.ok) {
        const errData = { totalCredits: null, totalUsage: null, remaining: null, error: `HTTP ${res.status}` };
        cachedOrCredits = { checkedAt: Date.now(), data: errData };
        return errData;
      }
      const payload = (await res.json()) as { data?: { total_credits?: number; total_usage?: number } };
      const totalCredits = typeof payload?.data?.total_credits === 'number' ? payload.data.total_credits : null;
      const totalUsage = typeof payload?.data?.total_usage === 'number' ? payload.data.total_usage : null;
      const remaining =
        totalCredits !== null && totalUsage !== null ? Math.max(0, totalCredits - totalUsage) : null;
      const data = { totalCredits, totalUsage, remaining };
      cachedOrCredits = { checkedAt: Date.now(), data };
      return data;
    } catch (err: unknown) {
      return {
        totalCredits: null,
        totalUsage: null,
        remaining: null,
        error: err instanceof Error ? err.message : 'Credits lookup failed',
      };
    } finally {
      inFlightOrCredits = null;
    }
  })();

  return inFlightOrCredits;
}

export async function GET(request: Request) {
  const auth = await requireAuth(request);
  if (auth.errorResponse || !auth.user) return auth.errorResponse ?? unauthorizedResponse();

  try {
    const [db, catalog, openrouterCredits] = await Promise.all([
      getDb(),
      loadBackendAiModels({ includeUnavailable: false }),
      fetchOpenRouterCredits(),
    ]);

    const availableIds = new Set(catalog.models.map((m) => m.id));
    let aiModelQueue = DEFAULT_QUEUE.filter((id) => availableIds.has(id));
    if (aiModelQueue.length === 0 && catalog.models.length > 0) {
      aiModelQueue = [catalog.models[0].id];
    }

    const usageSummary = {
      todayRequests: 0,
      todayTokens: 0,
      todayCostUsd: 0,
      monthRequests: 0,
      monthTokens: 0,
      monthCostUsd: 0,
      byProvider: {} as Record<string, { requests: number; tokens: number; costUsd: number }>,
    };

    if (db && ObjectId.isValid(auth.user.userId)) {
      const uid = new ObjectId(auth.user.userId);
      const userDoc = await db
        .collection('users')
        .findOne({ _id: uid }, { projection: { aiModelQueue: 1 } });

      const savedQueue = userDoc?.aiModelQueue;
      if (Array.isArray(savedQueue) && savedQueue.length > 0) {
        const filtered = savedQueue
          .map((x) => (typeof x === 'string' ? x.trim() : ''))
          .filter((id) => Boolean(id) && availableIds.has(id));
        if (filtered.length > 0) {
          aiModelQueue = filtered;
        }
      }

      const now = new Date();
      const startOfDay = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
      const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
      const usageColl = db.collection('ai_usage_logs');

      if (!usageIndexEnsured) {
        usageIndexEnsured = true;
        usageColl.createIndex({ userId: 1, createdAt: -1 }).catch(() => {
          usageIndexEnsured = false;
        });
      }

      const agg = await usageColl
        .aggregate<{
          today: Array<{ requests: number; tokens: number; costUsd: number }>;
          byProvider: Array<{ _id: string; requests: number; tokens: number; costUsd: number }>;
        }>([
          {
            $match: {
              createdAt: { $gte: thirtyDaysAgo },
              $or: [{ userId: uid }, { userId: auth.user.userId }],
            },
          },
          {
            $facet: {
              today: [
                { $match: { createdAt: { $gte: startOfDay } } },
                {
                  $group: {
                    _id: null,
                    requests: { $sum: 1 },
                    tokens: { $sum: { $ifNull: ['$totalTokens', 0] } },
                    costUsd: { $sum: { $ifNull: ['$costUsd', 0] } },
                  },
                },
              ],
              byProvider: [
                {
                  $group: {
                    _id: { $ifNull: ['$provider', 'other'] },
                    requests: { $sum: 1 },
                    tokens: { $sum: { $ifNull: ['$totalTokens', 0] } },
                    costUsd: { $sum: { $ifNull: ['$costUsd', 0] } },
                  },
                },
              ],
            },
          },
        ])
        .toArray();

      const facet = agg[0];
      if (facet) {
        const t = facet.today[0];
        if (t) {
          usageSummary.todayRequests = Number(t.requests || 0);
          usageSummary.todayTokens = Number(t.tokens || 0);
          usageSummary.todayCostUsd = Number(t.costUsd || 0);
        }
        for (const row of facet.byProvider) {
          const prov = String(row._id || 'other');
          const reqs = Number(row.requests || 0);
          const toks = Number(row.tokens || 0);
          const cost = Number(row.costUsd || 0);
          usageSummary.byProvider[prov] = { requests: reqs, tokens: toks, costUsd: cost };
          usageSummary.monthRequests += reqs;
          usageSummary.monthTokens += toks;
          usageSummary.monthCostUsd += cost;
        }
      }
    }

    return NextResponse.json({
      aiModelQueue,
      providers: catalog.providers,
      openrouterCredits,
      usage: usageSummary,
    });
  } catch (err: unknown) {
    console.error('AI preferences GET failed:', err);
    return NextResponse.json({ error: 'Failed to load AI preferences' }, { status: 500 });
  }
}

export async function PUT(request: Request) {
  const auth = await requireAuth(request);
  if (auth.errorResponse || !auth.user) return auth.errorResponse ?? unauthorizedResponse();

  try {
    const db = await getDb();
    if (!db) return NextResponse.json({ error: 'Database unavailable' }, { status: 503 });
    if (!ObjectId.isValid(auth.user.userId)) {
      return NextResponse.json({ error: 'Invalid user ID' }, { status: 400 });
    }

    const body = (await request.json().catch(() => ({}))) as { aiModelQueue?: unknown };
    if (!Array.isArray(body.aiModelQueue)) {
      return NextResponse.json({ error: 'aiModelQueue must be an array of model IDs.' }, { status: 400 });
    }

    const catalog = await loadBackendAiModels({ includeUnavailable: false });
    const availableIds = new Set(catalog.models.map((m) => m.id));
    const deduped: string[] = [];
    for (const rawId of body.aiModelQueue) {
      const id = typeof rawId === 'string' ? rawId.trim() : '';
      if (!id || deduped.includes(id)) continue;
      if (!availableIds.has(id)) {
        return NextResponse.json({ error: `Model "${id}" is not available in catalog.` }, { status: 400 });
      }
      deduped.push(id);
      if (deduped.length >= 10) break;
    }

    if (deduped.length === 0) {
      return NextResponse.json({ error: 'At least 1 model is required in the AI queue.' }, { status: 400 });
    }

    await db.collection('users').updateOne(
      { _id: new ObjectId(auth.user.userId) },
      { $set: { aiModelQueue: deduped, updatedAt: new Date() } }
    );

    return NextResponse.json({ success: true, aiModelQueue: deduped });
  } catch (err: unknown) {
    console.error('AI preferences PUT failed:', err);
    return NextResponse.json({ error: 'Failed to save AI engine queue' }, { status: 500 });
  }
}
