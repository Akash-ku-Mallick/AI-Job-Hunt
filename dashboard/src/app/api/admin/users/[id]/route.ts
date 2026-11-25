import { NextResponse } from 'next/server';
import { ObjectId } from 'mongodb';
import { getDb } from '@/app/lib/db';
import { requireAdmin } from '@/app/lib/auth';
import { logAdminAction } from '@/app/lib/adminAudit';
import { getAdminUserDetail } from '@/lib/admin/aggregations';

export const dynamic = 'force-dynamic';

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { errorResponse } = await requireAdmin(request, 'users:read');
  if (errorResponse) return errorResponse;

  try {
    const { id } = await params;
    if (!ObjectId.isValid(id)) return NextResponse.json({ error: 'Invalid user id' }, { status: 400 });
    const db = await getDb();
    if (!db) return NextResponse.json({ error: 'Database unavailable' }, { status: 503 });
    const data = await getAdminUserDetail(db, new ObjectId(id));
    if (!data) return NextResponse.json({ error: 'User not found' }, { status: 404 });
    return NextResponse.json({ success: true, data });
  } catch (err: any) {
    console.error('Admin user detail error:', err);
    return NextResponse.json({ error: err?.message || 'Failed to load user detail' }, { status: 500 });
  }
}

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { user: actor, errorResponse } = await requireAdmin(request, 'users:write');
  if (errorResponse || !actor) return errorResponse!;

  try {
    const { id } = await params;
    if (!ObjectId.isValid(id)) return NextResponse.json({ error: 'Invalid user id' }, { status: 400 });
    const targetId = new ObjectId(id);

    const db = await getDb();
    if (!db) return NextResponse.json({ error: 'Database unavailable' }, { status: 503 });

    const target = await db.collection('users').findOne({ _id: targetId });
    if (!target) return NextResponse.json({ error: 'User not found' }, { status: 404 });

    const body = await request.json().catch(() => ({}));
    const set: Record<string, unknown> = { updatedAt: new Date() };
    const auditDetails: Record<string, unknown> = { before: {}, after: {} };

    if (typeof body.isActive === 'boolean') {
      if (String(actor._id) === id && !body.isActive) {
        return NextResponse.json({ error: 'You cannot deactivate your own admin account.' }, { status: 400 });
      }
      (auditDetails.before as any).isActive = target.isActive;
      (auditDetails.after as any).isActive = body.isActive;
      set.isActive = body.isActive;
      if (!body.isActive) {
        await db.collection('refresh_tokens').updateMany(
          { userId: targetId },
          { $set: { revoked: true, sessionRevoked: true, revokedAt: new Date() } }
        );
      }
    }

    if (body.userType !== undefined) {
      if (actor.userType !== 'superadmin') {
        return NextResponse.json({ error: 'Only superadmin can change user roles.' }, { status: 403 });
      }
      if (!['user', 'admin', 'superadmin'].includes(body.userType)) {
        return NextResponse.json({ error: 'Invalid userType.' }, { status: 400 });
      }
      if (String(actor._id) === id && body.userType !== 'superadmin') {
        return NextResponse.json({ error: 'Cannot demote yourself.' }, { status: 400 });
      }
      (auditDetails.before as any).userType = target.userType;
      (auditDetails.after as any).userType = body.userType;
      set.userType = body.userType;
    }

    if (typeof body.analyticsConsent === 'boolean') {
      (auditDetails.before as any).analyticsConsent = target.analyticsConsent !== false;
      (auditDetails.after as any).analyticsConsent = body.analyticsConsent;
      set.analyticsConsent = body.analyticsConsent;
    }

    if (body.revokeSessions === true) {
      await db.collection('refresh_tokens').updateMany(
        { userId: targetId },
        { $set: { revoked: true, sessionRevoked: true, revokedAt: new Date() } }
      );
      (auditDetails.after as any).sessionsRevoked = true;
    }

    await db.collection('users').updateOne({ _id: targetId }, { $set: set });

    await logAdminAction({
      actorUserId: actor._id,
      actorEmail: actor.email,
      action: body.revokeSessions ? 'USER_SESSIONS_REVOKED' : 'USER_UPDATED',
      targetUserId: targetId,
      details: auditDetails,
      ipAddress: request.headers.get('x-forwarded-for') || 'Unknown',
      userAgent: request.headers.get('user-agent') || 'Unknown',
    });

    return NextResponse.json({ success: true });
  } catch (err: any) {
    console.error('Admin user update error:', err);
    return NextResponse.json({ error: err?.message || 'Failed to update user' }, { status: 500 });
  }
}
