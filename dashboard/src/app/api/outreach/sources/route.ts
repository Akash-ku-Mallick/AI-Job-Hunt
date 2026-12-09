import { NextResponse } from 'next/server';
import { ObjectId } from 'mongodb';
import { requireAuth, unauthorizedResponse } from '@/app/lib/auth';
import { getDb } from '@/app/lib/db';
import { C, oid, ser } from '@/app/lib/outreach';
import {
  ProspectSourceType,
  ScheduleInterval,
  clampInt,
  computeNextRunAt,
  recoverStaleProspectRuns,
  startProspectSourceRun,
  validateLinkedInUrlForType,
} from '@/app/lib/prospectSources';
import { runPythonJson } from '@/app/lib/python';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const auth = await requireAuth(request);
  if (auth.errorResponse || !auth.user) return auth.errorResponse ?? unauthorizedResponse();

  try {
    const sp = new URL(request.url).searchParams;
    const checkSession = sp.get('checkSession') === '1';
    const db = await getDb();
    if (!db) {
      return NextResponse.json({ sources: [], runs: [], dbConnected: false });
    }

    const userId = new ObjectId(auth.user.userId);
    await recoverStaleProspectRuns(db, userId);

    const [sources, runs, sessionStatus] = await Promise.all([
      db.collection(C.prospectSources).find({ userId }).sort({ updatedAt: -1 }).toArray(),
      db.collection(C.prospectSourceRuns).find({ userId }).sort({ startedAt: -1 }).limit(20).toArray(),
      checkSession
        ? runPythonJson(['-m', 'campaigns.prospect_scraper', 'session-status'], 15_000).catch(() => null)
        : Promise.resolve(null),
    ]);

    return NextResponse.json(ser({ sources, runs, sessionStatus, dbConnected: true }));
  } catch (error) {
    console.error('outreach sources GET failed:', error);
    return NextResponse.json({ error: 'Failed to load prospect sources' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const auth = await requireAuth(request);
  if (auth.errorResponse || !auth.user) return auth.errorResponse ?? unauthorizedResponse();

  try {
    const db = await getDb();
    if (!db) return NextResponse.json({ error: 'Database unavailable' }, { status: 503 });

    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const userId = new ObjectId(auth.user.userId);

    const sourceType: ProspectSourceType =
      body.sourceType === 'post_engagers' || body.sourceType === 'hiring_companies'
        ? body.sourceType
        : 'people_search';

    const rawUrl = typeof body.url === 'string' ? body.url.trim() : '';
    const urlError = validateLinkedInUrlForType(rawUrl, sourceType);
    if (urlError) {
      return NextResponse.json({ error: urlError }, { status: 400 });
    }

    const defaultName =
      sourceType === 'hiring_companies'
        ? 'Hiring Companies Signal'
        : sourceType === 'post_engagers'
          ? 'LinkedIn Post Engagers'
          : 'LinkedIn People Search';
    const name = (typeof body.name === 'string' ? body.name.trim() : '') || defaultName;

    const autoCampId =
      typeof body.autoEnrollCampaignId === 'string' && body.autoEnrollCampaignId.trim()
        ? oid(body.autoEnrollCampaignId)
        : null;

    if (body.autoEnrollCampaignId && !autoCampId) {
      return NextResponse.json({ error: 'Invalid auto-enroll campaign ID' }, { status: 400 });
    }

    const minTemp =
      body.autoEnrollMinTemp === 'hot' || body.autoEnrollMinTemp === 'cold'
        ? body.autoEnrollMinTemp
        : 'medium';

    const scheduleInterval: ScheduleInterval =
      body.scheduleInterval === 'daily' || body.scheduleInterval === 'weekly'
        ? body.scheduleInterval
        : 'manual';

    const maxPagesPerRun = clampInt(body.maxPagesPerRun, 1, 10, 2);
    const maxProfilesPerRun = clampInt(body.maxProfilesPerRun, 1, 60, 25);
    const dailyProfileCap = clampInt(body.dailyProfileCap, 5, 150, 40);
    const autoEnrich = body.autoEnrich !== false;
    const verifyPerRunLimit = autoEnrich
      ? clampInt(body.verifyPerRunLimit, 0, 60, maxProfilesPerRun)
      : 0;

    const now = new Date();
    const doc = {
      userId,
      name: name.slice(0, 100),
      sourceType,
      url: sourceType === 'hiring_companies' ? '' : rawUrl,
      status: 'active' as const,
      maxPagesPerRun,
      maxProfilesPerRun,
      dailyProfileCap,
      autoEnrich,
      verifyPerRunLimit,
      autoEnrollCampaignId: autoCampId,
      autoEnrollMinTemp: minTemp,
      scheduleInterval,
      nextPageCursor: 1,
      nextRunAt: body.runNow === true ? computeNextRunAt(scheduleInterval, now) : (scheduleInterval === 'manual' ? null : now),
      stats: {
        totalScraped: 0,
        totalInserted: 0,
        totalVerified: 0,
        totalHot: 0,
        totalEnrolled: 0,
        runs: 0,
      },
      lastRunAt: null,
      lastError: null,
      createdAt: now,
      updatedAt: now,
    };

    const insertRes = await db.collection(C.prospectSources).insertOne(doc);
    const created = await db.collection(C.prospectSources).findOne({ _id: insertRes.insertedId });

    let runResult: Record<string, unknown> | null = null;
    if (body.runNow === true && created) {
      runResult = await startProspectSourceRun(db, userId, created);
    }

    return NextResponse.json(ser({ success: true, source: created, runResult }), { status: 201 });
  } catch (error) {
    console.error('outreach sources POST failed:', error);
    return NextResponse.json({ error: 'Failed to create prospect source' }, { status: 500 });
  }
}
