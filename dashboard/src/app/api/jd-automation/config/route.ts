import { requireAuth } from '@/app/lib/auth';
import { NextResponse } from 'next/server';
import { getDb } from '@/app/lib/db';
import { ObjectId } from 'mongodb';
import { DEFAULT_JD_OUTREACH_CONFIG, IJdOutreachConfig } from '@/types/jdOutreachConfig';

let indexEnsured = false;
async function ensureIndex(db: any) {
  if (indexEnsured) return;
  try {
    await db.collection('jd_outreach_configs').createIndex(
      { user_id: 1 },
      { unique: true, background: true }
    );
    indexEnsured = true;
  } catch (err) {
    console.error('Failed to ensure index on jd_outreach_configs:', err);
  }
}

/**
 * GET /api/jd-automation/config
 * Retrieves the outreach configuration for the authenticated user (enforced via Application-Level RLS).
 */
export async function GET(request: Request) {
  const authCheck = await requireAuth(request);
  if (authCheck.errorResponse) return authCheck.errorResponse;
  if (!authCheck.user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const db = await getDb();
    if (!db) {
      return NextResponse.json({
        ...DEFAULT_JD_OUTREACH_CONFIG,
        user_id: authCheck.user.userId,
      });
    }

    await ensureIndex(db);

    const userObjectId = new ObjectId(authCheck.user.userId);
    // Strict RLS query: only allow access to the authenticated user's record
    const doc = await db.collection('jd_outreach_configs').findOne({ user_id: userObjectId });

    if (!doc) {
      return NextResponse.json({
        ...DEFAULT_JD_OUTREACH_CONFIG,
        user_id: authCheck.user.userId,
      });
    }

    // Merge with defaults to ensure all newly added config fields are populated
    const mergedConfig: IJdOutreachConfig = {
      ...DEFAULT_JD_OUTREACH_CONFIG,
      ...doc,
      _id: doc._id.toString(),
      user_id: authCheck.user.userId,
      archetypes: {
        ...DEFAULT_JD_OUTREACH_CONFIG.archetypes,
        ...(doc.archetypes || {}),
      },
      opener: {
        ...DEFAULT_JD_OUTREACH_CONFIG.opener,
        ...(doc.opener || {}),
      },
      limits: {
        ...DEFAULT_JD_OUTREACH_CONFIG.limits,
        ...(doc.limits || {}),
      },
      signature: {
        ...DEFAULT_JD_OUTREACH_CONFIG.signature,
        ...(doc.signature || {}),
      },
      aiModel: {
        ...DEFAULT_JD_OUTREACH_CONFIG.aiModel,
        ...(doc.aiModel || {}),
      },
      bannedPhrases: Array.isArray(doc.bannedPhrases) ? doc.bannedPhrases : DEFAULT_JD_OUTREACH_CONFIG.bannedPhrases,
      styleGuidelines: typeof doc.styleGuidelines === 'string' ? doc.styleGuidelines : '',
    };

    return NextResponse.json(mergedConfig);
  } catch (error: any) {
    console.error('Error fetching jd outreach config:', error);
    return NextResponse.json({ error: error.message || 'Failed to read outreach config' }, { status: 500 });
  }
}

/**
 * POST /api/jd-automation/config
 * Upserts the outreach configuration for the authenticated user (enforced via Application-Level RLS).
 */
export async function POST(request: Request) {
  const authCheck = await requireAuth(request);
  if (authCheck.errorResponse) return authCheck.errorResponse;
  if (!authCheck.user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const db = await getDb();
    if (!db) {
      return NextResponse.json({ error: 'Database connection offline' }, { status: 503 });
    }

    await ensureIndex(db);

    const incoming = await request.json();
    if (!incoming || typeof incoming !== 'object') {
      return NextResponse.json({ error: 'Invalid configuration payload' }, { status: 400 });
    }

    // Anti-tamper: strip any user_id or _id sent by client to prevent privilege escalation
    const { _id: _ignoredId, user_id: _ignoredUserId, ...safePayload } = incoming;

    const userObjectId = new ObjectId(authCheck.user.userId);
    const now = new Date();

    // RLS upsert: guarantees record is owned exclusively by the authenticated user
    const result = await db.collection('jd_outreach_configs').findOneAndUpdate(
      { user_id: userObjectId },
      {
        $set: {
          ...safePayload,
          user_id: userObjectId,
          updated_at: now,
        },
        $setOnInsert: {
          created_at: now,
        },
      },
      { upsert: true, returnDocument: 'after' }
    );

    const updated = result;
    return NextResponse.json({
      success: true,
      message: 'Outreach configuration saved successfully!',
      config: updated ? { ...updated, _id: updated._id.toString(), user_id: authCheck.user.userId } : safePayload,
    });
  } catch (error: any) {
    console.error('Error saving jd outreach config:', error);
    return NextResponse.json({ error: error.message || 'Failed to save outreach config' }, { status: 500 });
  }
}

