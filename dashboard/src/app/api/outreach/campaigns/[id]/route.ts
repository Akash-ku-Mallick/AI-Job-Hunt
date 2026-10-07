import { NextResponse } from 'next/server';
import { ObjectId } from 'mongodb';
import { requireAuth, unauthorizedResponse } from '@/app/lib/auth';
import { getDb } from '@/app/lib/db';
import { runPythonJson } from '@/app/lib/python';
import { ACTIVE_STATES, C, campaignForUser, normalizeSettings, normalizeSteps, ser } from '@/app/lib/outreach';

export const dynamic = 'force-dynamic';

const TRANSITIONS: Record<string, string[]> = {
  draft: ['active', 'archived'],
  active: ['paused', 'archived'],
  paused: ['active', 'archived'],
  completed: ['archived'],
  archived: [],
};

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAuth(request);
  if (auth.errorResponse || !auth.user) return auth.errorResponse ?? unauthorizedResponse();
  try {
    const { id } = await params;
    const db = await getDb();
    if (!db) return NextResponse.json({ error: 'Database unavailable' }, { status: 503 });
    const userId = new ObjectId(auth.user.userId);
    const campaign = await campaignForUser(db, userId, id);
    if (!campaign) return NextResponse.json({ error: 'Campaign not found' }, { status: 404 });
    const [states, perStep, mailbox] = await Promise.all([
      db.collection(C.enrollments).aggregate([
        { $match: { campaignId: campaign._id } }, { $group: { _id: '$state', n: { $sum: 1 } } },
      ]).toArray(),
      db.collection(C.events).aggregate([
        { $match: { campaignId: campaign._id, type: 'sent' } }, { $group: { _id: '$meta.stepIndex', n: { $sum: 1 } } },
      ]).toArray(),
      campaign.mailboxId ? db.collection(C.mailboxes).findOne({ _id: campaign.mailboxId }, { projection: { email: 1, limits: 1, timezone: 1 } }) : null,
    ]);
    return NextResponse.json(ser({
      campaign,
      states: Object.fromEntries(states.map((s) => [s._id, s.n])),
      sentPerStep: Object.fromEntries(perStep.map((s) => [String(s._id ?? 0), s.n])),
      mailbox,
    }));
  } catch (error) {
    console.error('get campaign failed:', error);
    return NextResponse.json({ error: 'Failed to load campaign' }, { status: 500 });
  }
}

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAuth(request);
  if (auth.errorResponse || !auth.user) return auth.errorResponse ?? unauthorizedResponse();
  try {
    const { id } = await params;
    const db = await getDb();
    if (!db) return NextResponse.json({ error: 'Database unavailable' }, { status: 503 });
    const userId = new ObjectId(auth.user.userId);
    const campaign = await campaignForUser(db, userId, id);
    if (!campaign) return NextResponse.json({ error: 'Campaign not found' }, { status: 404 });
    if (campaign.status === 'archived') return NextResponse.json({ error: 'Campaign is archived' }, { status: 409 });
    const body = await request.json().catch(() => ({}));
    const set: Record<string, unknown> = { updatedAt: new Date() };
    try {
      if (typeof body.name === 'string' && body.name.trim()) set.name = body.name.trim().slice(0, 120);
      if (body.goal) set.goal = { role: String(body.goal.role || '').slice(0, 120), pitch: String(body.goal.pitch || '').slice(0, 2000) };
      if (body.steps) set.steps = normalizeSteps(body.steps);
      if (body.settings) set.settings = normalizeSettings(body.settings, campaign.settings);
    } catch (e: any) {
      return NextResponse.json({ error: e.message }, { status: 400 });
    }

    if (body.status && body.status !== campaign.status) {
      if (!(TRANSITIONS[campaign.status] || []).includes(body.status)) {
        return NextResponse.json({ error: `Cannot change a ${campaign.status} campaign to ${body.status}` }, { status: 409 });
      }
      if (body.status === 'active') {
        let mailboxId = campaign.mailboxId;
        try {
          const res = await runPythonJson<{ success: boolean; mailbox?: { _id: string }; error?: string }>(
            ['-m', 'campaigns.cli', 'mailbox', '--user-id', auth.user.userId], 60_000);
          if (res.success && res.mailbox?._id) mailboxId = new ObjectId(res.mailbox._id);
        } catch { /* checked below */ }
        if (!mailboxId) {
          return NextResponse.json({ error: 'Set up your sending email on the Profile page first (SMTP + app password).' }, { status: 409 });
        }
        set.mailboxId = mailboxId;
        set.startedAt = campaign.startedAt || new Date();
        // contacts added while it was a draft now point at the mailbox too
        await db.collection(C.enrollments).updateMany({ campaignId: campaign._id, mailboxId: null }, { $set: { mailboxId } });
      }
      if (body.status === 'paused') set.pausedAt = new Date();
      set.status = body.status;
      if (body.status === 'archived') {
        const now = new Date();
        const active = await db.collection(C.enrollments)
          .find({ campaignId: campaign._id, state: { $in: ACTIVE_STATES } }, { projection: { _id: 1, contactId: 1 } }).toArray();
        await db.collection(C.enrollments).updateMany({ _id: { $in: active.map((e) => e._id) } }, {
          $set: { state: 'stopped', active: false, stoppedReason: 'Campaign archived', nextRunAt: null, endedAt: now, updatedAt: now },
        });
        await db.collection('hr_user_interactions').updateMany(
          { userId, contactId: { $in: active.map((e) => e.contactId) } },
          { $set: { activeEnrollmentId: null, prospectStatus: 'contacted', updatedAt: now } });
        await db.collection(C.drafts).updateMany({ campaignId: campaign._id, status: { $in: ['pending', 'approved'] }, kind: { $ne: 'reply' } },
          { $set: { status: 'stale', updatedAt: now } });
      }
    }
    await db.collection(C.campaigns).updateOne({ _id: campaign._id }, { $set: set });
    const updated = await db.collection(C.campaigns).findOne({ _id: campaign._id });
    return NextResponse.json(ser({ campaign: updated }));
  } catch (error) {
    console.error('update campaign failed:', error);
    return NextResponse.json({ error: 'Failed to update campaign' }, { status: 500 });
  }
}
