import { NextResponse } from 'next/server';
import { randomBytes } from 'crypto';
import { ObjectId } from 'mongodb';
import { requireAuth, unauthorizedResponse } from '@/app/lib/auth';
import { getDb } from '@/app/lib/db';
import { runPythonJson } from '@/app/lib/python';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const auth = await requireAuth(request);
  if (auth.errorResponse || !auth.user) return auth.errorResponse ?? unauthorizedResponse();
  if (!ObjectId.isValid(auth.user.userId)) return unauthorizedResponse();

  try {
    const db = await getDb();
    if (!db) return NextResponse.json({ error: 'Database unavailable.' }, { status: 503 });

    const tunnel = await runPythonJson<{ server_ok: boolean; public_url: string | null }>(
      ['-m', 'reporting.tunnel_host', 'start'],
      20_000
    );

    if (!tunnel.public_url) {
      return NextResponse.json(
        { error: 'Cloudflare Quick Tunnel is not active yet. Check internet connectivity and cloudflared.' },
        { status: 503 }
      );
    }

    const code = randomBytes(16).toString('hex');
    const now = new Date();
    const expiresAt = new Date(now.getTime() + 10 * 60 * 1000);

    await db.collection('fcm_pairing_codes').insertOne({
      code,
      userId: new ObjectId(auth.user.userId),
      createdAt: now,
      expiresAt,
      usedAt: null,
    });

    const pairUrl = `${tunnel.public_url.replace(/\/$/, '')}/push-pair?code=${encodeURIComponent(code)}`;
    return NextResponse.json({
      success: true,
      pairUrl,
      expiresAt: expiresAt.toISOString(),
    });
  } catch (err) {
    console.error('Error creating mobile FCM pair link:', err);
    return NextResponse.json({ error: 'Failed to create mobile pairing link' }, { status: 500 });
  }
}
