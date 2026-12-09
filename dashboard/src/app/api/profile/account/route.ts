import { NextResponse } from 'next/server';
import { ObjectId, type Db } from 'mongodb';
import { getDb } from '@/app/lib/db';
import {
  clearAuthCookies,
  isAdminHost,
  requireAuth,
  revokeSession,
  unauthorizedResponse,
  verifyPassword,
} from '@/app/lib/auth';
import { deleteFromCloudinary } from '@/app/lib/cloudinary';
import type { IUser } from '@/app/lib/models';

export const dynamic = 'force-dynamic';

export type AccountRemovalMode = 'revoke_access' | 'delete_completely';

const USER_OWNED_COLLECTIONS = [
  'refresh_tokens',
  'jobs',
  'hr_user_interactions',
  'email_threads',
  'received_emails',
  'blacklisted_companies',
  'user_integrations',
  'user_search_configs',
  'jd_outreach_configs',
  'tailored_resumes',
  'referrals',
  'agencies',
  'agency_notes',
  'activity_logs',
  'ai_interaction_feedback',
  'run_reports',
  'fcm_tokens',
  'fcm_pairing_codes',
  'user_behavior_events',
  'automation_settings',
  'automation_runs',
  'automation_queue',
  'automation_logs',
  'automation_commands',
  'outreach_mailboxes',
  'outreach_campaigns',
  'outreach_enrollments',
  'outreach_threads',
  'outreach_messages',
  'outreach_drafts',
  'outreach_suppressions',
  'outreach_send_counters',
  'outreach_events',
  'outreach_tasks',
  'outreach_companies',
  'prospect_sources',
  'prospect_source_runs',
] as const;

async function revokeAllUserSessions(
  db: Db,
  userObjectId: ObjectId,
  userIdStr: string,
  currentSid?: string
): Promise<void> {
  const userIdFilter = { $in: [userObjectId, userIdStr] } as Record<string, unknown>;
  const sidsRaw = await db
    .collection('refresh_tokens')
    .distinct('sid', { userId: userIdFilter, sid: { $type: 'string', $ne: '' } });

  const sids = new Set<string>(
    sidsRaw.filter((s): s is string => typeof s === 'string' && s.length > 0)
  );
  if (currentSid) {
    sids.add(currentSid);
  }

  await Promise.all(Array.from(sids).map((sid) => revokeSession(sid)));
  await db.collection('refresh_tokens').updateMany(
    { userId: userIdFilter },
    { $set: { revoked: true, sessionRevoked: true, revokedAt: new Date() } }
  );
}

export async function DELETE(request: Request) {
  const { user: authUser, errorResponse } = await requireAuth(request);
  if (errorResponse) return errorResponse;
  if (!authUser || !ObjectId.isValid(authUser.userId)) {
    return unauthorizedResponse();
  }

  let body: Record<string, unknown> = {};
  try {
    const parsed = await request.json();
    if (parsed && typeof parsed === 'object') {
      body = parsed as Record<string, unknown>;
    }
  } catch {
    return NextResponse.json({ error: 'Invalid request payload.' }, { status: 400 });
  }

  const mode = body.mode;
  if (mode !== 'revoke_access' && mode !== 'delete_completely') {
    return NextResponse.json(
      { error: 'Invalid mode. Use "revoke_access" or "delete_completely".' },
      { status: 400 }
    );
  }

  const password = typeof body.password === 'string' ? body.password : '';
  if (!password) {
    return NextResponse.json(
      { error: 'Current password is required to confirm this action.' },
      { status: 400 }
    );
  }

  const confirmationText =
    typeof body.confirmationText === 'string' ? body.confirmationText.trim().toUpperCase() : '';
  if (mode === 'delete_completely' && confirmationText !== 'DELETE') {
    return NextResponse.json(
      { error: 'Type DELETE to confirm permanent account and data removal.' },
      { status: 400 }
    );
  }

  const db = await getDb();
  if (!db) {
    return NextResponse.json({ error: 'Database service unavailable.' }, { status: 503 });
  }

  const userObjectId = new ObjectId(authUser.userId);
  const usersColl = db.collection<IUser>('users');
  const user = await usersColl.findOne({ _id: userObjectId });

  if (!user) {
    return NextResponse.json({ error: 'User account not found.' }, { status: 404 });
  }

  const passwordOk = await verifyPassword(password, user.password);
  if (!passwordOk) {
    return NextResponse.json(
      { error: 'Incorrect password. Account action cancelled.' },
      { status: 403 }
    );
  }

  const adminHost = isAdminHost(request);
  const now = new Date();

  try {
    await revokeAllUserSessions(db, userObjectId, authUser.userId, authUser.sid);

    if (mode === 'revoke_access') {
      await Promise.all([
        usersColl.updateOne(
          { _id: userObjectId },
          {
            $set: {
              isActive: false,
              accessRevokedAt: now,
              accessRevocationReason: 'user_self_revoked',
              updatedAt: now,
            } as Partial<IUser> & Record<string, unknown>,
          }
        ),
        db.collection('automation_settings').updateMany(
          { userId: { $in: [userObjectId, authUser.userId] } },
          { $set: { enabled: false, updatedAt: now } }
        ),
        db.collection('outreach_campaigns').updateMany(
          { userId: { $in: [userObjectId, authUser.userId] }, status: 'active' },
          { $set: { status: 'paused', updatedAt: now } }
        ),
        db.collection('activity_logs').insertOne({
          userId: userObjectId,
          type: 'ACCOUNT_ACCESS_REVOKED',
          title: 'Account access removed',
          description: `Access revoked by user '${user.email}'. Saved data remains preserved.`,
          status: 'SUCCESS',
          tags: ['AUTH', 'ACCOUNT_ACCESS'],
          color: 'amber',
          timestamp: now,
          date_str: now.toISOString().split('T')[0],
        }),
      ]);

      const response = NextResponse.json({
        success: true,
        mode,
        message: 'Platform access removed. Your saved data remains preserved.',
      });
      clearAuthCookies(response, { adminHost });
      return response;
    }

    // mode === 'delete_completely': purge Cloudinary assets, owned collections, shared-pool attribution, and user record.
    const userIdFilter = { $in: [userObjectId, authUser.userId] } as Record<string, unknown>;
    const tailoredDocs = await db
      .collection<{ publicId?: string }>('tailored_resumes')
      .find({ userId: userIdFilter }, { projection: { publicId: 1 } })
      .toArray();

    const cloudinaryIds = new Set<string>();
    if (user.resume?.publicId) cloudinaryIds.add(user.resume.publicId);
    for (const doc of tailoredDocs) {
      if (doc.publicId) cloudinaryIds.add(doc.publicId);
    }

    if (cloudinaryIds.size > 0) {
      await Promise.allSettled(
        Array.from(cloudinaryIds).map((publicId) => deleteFromCloudinary(publicId))
      );
    }

    await Promise.all([
      ...USER_OWNED_COLLECTIONS.map((collName) =>
        db.collection(collName).deleteMany({ userId: userIdFilter })
      ),
      db.collection('hr_contacts').updateMany(
        { 'addedBy.userId': { $in: [userObjectId, authUser.userId] } },
        { $unset: { addedBy: '' } }
      ),
      db.collection('hr_contacts').updateMany(
        { 'contributedBy.userId': { $in: [userObjectId, authUser.userId] } },
        { $unset: { contributedBy: '' } }
      ),
    ]);

    await usersColl.deleteOne({ _id: userObjectId });

    const response = NextResponse.json({
      success: true,
      mode,
      message: 'Your account and all associated platform data have been permanently deleted.',
    });
    clearAuthCookies(response, { adminHost });
    return response;
  } catch (err) {
    console.error('Account removal error:', err);
    return NextResponse.json(
      { error: 'Failed to process account removal request.' },
      { status: 500 }
    );
  }
}
