import { NextResponse } from 'next/server';
import { ObjectId } from 'mongodb';
import { requireAuth, unauthorizedResponse } from '@/app/lib/auth';
import { getDb } from '@/app/lib/db';
import { C, oid, ser } from '@/app/lib/outreach';
import {
  ProspectSourceType,
  ScheduleInterval,
  computeNextRunAt,
  validateLinkedInUrlForType,
} from '@/app/lib/prospectSources';

export const dynamic = 'force-dynamic';

function clampNum(value: unknown, min: number, max: number): number | null {
  const n = Number(value);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n))) : null;
}

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAuth(request);
  if (auth.errorResponse || !auth.user) return auth.errorResponse ?? unauthorizedResponse();

  try {
    const { id } = await params;
    const sourceId = oid(id);
    if (!sourceId) return NextResponse.json({ error: 'Invalid source ID' }, { status: 400 });

    const db = await getDb();
    if (!db) return NextResponse.json({ error: 'Database unavailable' }, { status: 503 });

    const userId = new ObjectId(auth.user.userId);
    const existing = await db.collection(C.prospectSources).findOne({ _id: sourceId, userId });
    if (!existing) return NextResponse.json({ error: 'Prospect source not found' }, { status: 404 });

    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const setFields: Record<string, unknown> = { updatedAt: new Date() };

    const nextSourceType: ProspectSourceType =
      body.sourceType === 'people_search' || body.sourceType === 'post_engagers' || body.sourceType === 'hiring_companies'
        ? body.sourceType
        : ((existing.sourceType as ProspectSourceType) || 'people_search');

    if (typeof body.sourceType === 'string') {
      setFields.sourceType = nextSourceType;
    }

    if (typeof body.url === 'string' || typeof body.sourceType === 'string') {
      const candidateUrl = typeof body.url === 'string' ? body.url.trim() : String(existing.url || '');
      const urlErr = validateLinkedInUrlForType(candidateUrl, nextSourceType);
      if (urlErr) return NextResponse.json({ error: urlErr }, { status: 400 });
      setFields.url = nextSourceType === 'hiring_companies' ? '' : candidateUrl;
      if (candidateUrl !== String(existing.url || '')) {
        setFields.nextPageCursor = 1;
      }
    }

    if (typeof body.name === 'string' && body.name.trim()) setFields.name = body.name.trim().slice(0, 100);
    if (body.status === 'active' || body.status === 'paused') setFields.status = body.status;
    if (typeof body.autoEnrich === 'boolean') setFields.autoEnrich = body.autoEnrich;

    const maxPages = clampNum(body.maxPagesPerRun, 1, 10);
    if (maxPages !== null) setFields.maxPagesPerRun = maxPages;

    const maxProfiles = clampNum(body.maxProfilesPerRun, 1, 60);
    if (maxProfiles !== null) setFields.maxProfilesPerRun = maxProfiles;

    const dailyCap = clampNum(body.dailyProfileCap, 5, 150);
    if (dailyCap !== null) setFields.dailyProfileCap = dailyCap;

    const verifyLimit = clampNum(body.verifyPerRunLimit, 0, 60);
    if (verifyLimit !== null) setFields.verifyPerRunLimit = verifyLimit;

    if (body.resetCursor === true) setFields.nextPageCursor = 1;

    if (body.scheduleInterval === 'manual' || body.scheduleInterval === 'daily' || body.scheduleInterval === 'weekly') {
      const interval = body.scheduleInterval as ScheduleInterval;
      setFields.scheduleInterval = interval;
      setFields.nextRunAt = computeNextRunAt(interval);
    }

    if (body.autoEnrollCampaignId === null || body.autoEnrollCampaignId === '') {
      setFields.autoEnrollCampaignId = null;
    } else if (typeof body.autoEnrollCampaignId === 'string') {
      const campId = oid(body.autoEnrollCampaignId);
      if (!campId) return NextResponse.json({ error: 'Invalid campaign ID' }, { status: 400 });
      setFields.autoEnrollCampaignId = campId;
    }

    if (body.autoEnrollMinTemp === 'hot' || body.autoEnrollMinTemp === 'medium' || body.autoEnrollMinTemp === 'cold') {
      setFields.autoEnrollMinTemp = body.autoEnrollMinTemp;
    }

    const updated = await db
      .collection(C.prospectSources)
      .findOneAndUpdate({ _id: sourceId, userId }, { $set: setFields }, { returnDocument: 'after' });

    if (!updated) return NextResponse.json({ error: 'Prospect source not found' }, { status: 404 });
    return NextResponse.json(ser({ success: true, source: updated }));
  } catch (error) {
    console.error('outreach source PATCH failed:', error);
    return NextResponse.json({ error: 'Failed to update prospect source' }, { status: 500 });
  }
}

export async function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAuth(request);
  if (auth.errorResponse || !auth.user) return auth.errorResponse ?? unauthorizedResponse();

  try {
    const { id } = await params;
    const sourceId = oid(id);
    if (!sourceId) return NextResponse.json({ error: 'Invalid source ID' }, { status: 400 });

    const db = await getDb();
    if (!db) return NextResponse.json({ error: 'Database unavailable' }, { status: 503 });

    const userId = new ObjectId(auth.user.userId);
    const del = await db.collection(C.prospectSources).deleteOne({ _id: sourceId, userId });
    if (!del.deletedCount) return NextResponse.json({ error: 'Prospect source not found' }, { status: 404 });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('outreach source DELETE failed:', error);
    return NextResponse.json({ error: 'Failed to delete prospect source' }, { status: 500 });
  }
}
