import { NextResponse } from 'next/server';
import { ObjectId } from 'mongodb';
import { requireAuth, unauthorizedResponse } from '@/app/lib/auth';
import { getDb } from '@/app/lib/db';
import { runPythonJson } from '@/app/lib/python';
import {
  getFirebaseWebConfig,
  isFcmServiceAccountConfigured,
} from '@/lib/notifications/fcmServerConfig';

export const dynamic = 'force-dynamic';

export interface TunnelStatusPayload {
  server_ok: boolean;
  tunnel_alive: boolean;
  public_url: string | null;
  index_url?: string | null;
  local_index_url?: string | null;
  port: number;
  cloudflared_installed: boolean;
}

export async function GET(request: Request) {
  const auth = await requireAuth(request);
  if (auth.errorResponse || !auth.user) return auth.errorResponse ?? unauthorizedResponse();
  if (!ObjectId.isValid(auth.user.userId)) return unauthorizedResponse();

  try {
    const db = await getDb();
    const userId = new ObjectId(auth.user.userId);

    const [devicesRaw, reportsRaw, tunnel] = await Promise.all([
      db
        ? db
            .collection('fcm_tokens')
            .find({ userId })
            .sort({ updatedAt: -1 })
            .limit(20)
            .toArray()
        : Promise.resolve([]),
      db
        ? db
            .collection('run_reports')
            .find({ userId })
            .sort({ createdAt: -1 })
            .limit(25)
            .toArray()
        : Promise.resolve([]),
      runPythonJson<TunnelStatusPayload>(['-m', 'reporting.tunnel_host', 'status'], 10_000).catch(
        (): TunnelStatusPayload => ({
          server_ok: false,
          tunnel_alive: false,
          public_url: null,
          index_url: null,
          local_index_url: null,
          port: Number(process.env.REPORT_SERVER_PORT || 8787),
          cloudflared_installed: false,
        })
      ),
    ]);

    const devices = devicesRaw.map((d) => {
      const tok = String(d.token || '');
      return {
        _id: String(d._id),
        deviceLabel: String(d.deviceLabel || 'Browser'),
        tokenTail: tok.length > 8 ? `...${tok.slice(-8)}` : tok,
        lastUsedAt: d.lastUsedAt instanceof Date ? d.lastUsedAt.toISOString() : null,
        createdAt: d.createdAt instanceof Date ? d.createdAt.toISOString() : null,
      };
    });

    const recentReports = reportsRaw.map((r) => ({
      _id: String(r._id),
      reportId: String(r.reportId || ''),
      processType: String(r.processType || 'run'),
      status: String(r.status || 'ok'),
      headline: String(r.headline || 'Run Report'),
      filename: String(r.filename || ''),
      localUrl: String(r.localUrl || ''),
      publicUrl: r.publicUrl ? String(r.publicUrl) : null,
      createdAt: r.createdAt instanceof Date ? r.createdAt.toISOString() : null,
    }));

    return NextResponse.json({
      success: true,
      fcmServiceAccountConfigured: isFcmServiceAccountConfigured(),
      webConfig: getFirebaseWebConfig(),
      devices,
      recentReports,
      tunnel,
    });
  } catch (err) {
    console.error('Error loading notification status:', err);
    return NextResponse.json({ error: 'Failed to load notification status' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const auth = await requireAuth(request);
  if (auth.errorResponse || !auth.user) return auth.errorResponse ?? unauthorizedResponse();
  if (!ObjectId.isValid(auth.user.userId)) return unauthorizedResponse();

  try {
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const token = String(body.token || '').trim();
    if (!token) {
      return NextResponse.json({ error: 'FCM token is required.' }, { status: 400 });
    }

    const db = await getDb();
    if (!db) {
      return NextResponse.json({ error: 'Database unavailable.' }, { status: 503 });
    }

    const userId = new ObjectId(auth.user.userId);
    const now = new Date();
    const deviceLabel = String(body.deviceLabel || 'Laptop Browser').trim().slice(0, 80);
    const userAgent = String(body.userAgent || '').trim().slice(0, 300);

    await db.collection('fcm_tokens').updateOne(
      { userId, token },
      {
        $set: { deviceLabel, userAgent, updatedAt: now, lastUsedAt: now },
        $setOnInsert: { createdAt: now },
      },
      { upsert: true }
    );

    return NextResponse.json({ success: true });
  } catch (err) {
    console.error('Error saving FCM token:', err);
    return NextResponse.json({ error: 'Failed to save FCM token' }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  const auth = await requireAuth(request);
  if (auth.errorResponse || !auth.user) return auth.errorResponse ?? unauthorizedResponse();
  if (!ObjectId.isValid(auth.user.userId)) return unauthorizedResponse();

  const { searchParams } = new URL(request.url);
  const id = String(searchParams.get('id') || '').trim();
  if (!ObjectId.isValid(id)) {
    return NextResponse.json({ error: 'Valid token id is required.' }, { status: 400 });
  }

  try {
    const db = await getDb();
    if (!db) return NextResponse.json({ error: 'Database unavailable.' }, { status: 503 });

    await db.collection('fcm_tokens').deleteOne({
      _id: new ObjectId(id),
      userId: new ObjectId(auth.user.userId),
    });

    return NextResponse.json({ success: true });
  } catch (err) {
    console.error('Error deleting FCM token:', err);
    return NextResponse.json({ error: 'Failed to remove device' }, { status: 500 });
  }
}
