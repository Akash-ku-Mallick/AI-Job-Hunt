import { NextResponse } from 'next/server';
import { ObjectId } from 'mongodb';
import { requireAuth, unauthorizedResponse } from '@/app/lib/auth';
import { getDb } from '@/app/lib/db';
import { C, oid, ser } from '@/app/lib/outreach';

export const dynamic = 'force-dynamic';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DOMAIN_RE = /^[a-z0-9.-]+\.[a-z]{2,}$/;

/** The user's do-not-contact list (global hard bounces are not listed and cannot be removed here). */
export async function GET(request: Request) {
  const auth = await requireAuth(request);
  if (auth.errorResponse || !auth.user) return auth.errorResponse ?? unauthorizedResponse();
  const db = await getDb();
  if (!db) return NextResponse.json({ items: [] });
  const items = await db.collection(C.suppressions).find({ userId: new ObjectId(auth.user.userId) }).sort({ at: -1 }).limit(500).toArray();
  return NextResponse.json(ser({ items }));
}

/** { value: "someone@x.com" | "x.com" } */
export async function POST(request: Request) {
  const auth = await requireAuth(request);
  if (auth.errorResponse || !auth.user) return auth.errorResponse ?? unauthorizedResponse();
  const body = await request.json().catch(() => ({}));
  const value = String(body.value || '').trim().toLowerCase().replace(/^@/, '');
  const isEmail = EMAIL_RE.test(value);
  if (!isEmail && !DOMAIN_RE.test(value)) return NextResponse.json({ error: 'Enter an email address or a domain' }, { status: 400 });
  const db = await getDb();
  if (!db) return NextResponse.json({ error: 'Database unavailable' }, { status: 503 });
  const key = { userId: new ObjectId(auth.user.userId), ...(isEmail ? { email: value } : { domain: value }) };
  await db.collection(C.suppressions).updateOne(key, { $set: { reason: 'manual', at: new Date() } }, { upsert: true });
  return NextResponse.json({ ok: true });
}

export async function DELETE(request: Request) {
  const auth = await requireAuth(request);
  if (auth.errorResponse || !auth.user) return auth.errorResponse ?? unauthorizedResponse();
  const _id = oid(new URL(request.url).searchParams.get('id'));
  if (!_id) return NextResponse.json({ error: 'Invalid id' }, { status: 400 });
  const db = await getDb();
  if (!db) return NextResponse.json({ error: 'Database unavailable' }, { status: 503 });
  await db.collection(C.suppressions).deleteOne({ _id, userId: new ObjectId(auth.user.userId) });
  return NextResponse.json({ ok: true });
}
