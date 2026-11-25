import { ObjectId } from 'mongodb';
import { getDb } from './db';

export interface AdminAuditInput {
  actorUserId?: ObjectId | string | null;
  actorEmail: string;
  action: string;
  targetUserId?: ObjectId | string | null;
  details?: Record<string, unknown>;
  ipAddress?: string;
  userAgent?: string;
}

export async function logAdminAction(input: AdminAuditInput): Promise<void> {
  try {
    const db = await getDb();
    if (!db) return;
    await db.collection('admin_audit_logs').insertOne({
      actorUserId:
        input.actorUserId && ObjectId.isValid(String(input.actorUserId))
          ? new ObjectId(String(input.actorUserId))
          : null,
      actorEmail: input.actorEmail,
      action: input.action,
      targetUserId:
        input.targetUserId && ObjectId.isValid(String(input.targetUserId))
          ? new ObjectId(String(input.targetUserId))
          : null,
      details: input.details || {},
      ipAddress: input.ipAddress || 'Unknown',
      userAgent: input.userAgent || 'Unknown',
      timestamp: new Date(),
    });
  } catch (err) {
    console.warn('Failed to write admin_audit_logs:', err);
  }
}
