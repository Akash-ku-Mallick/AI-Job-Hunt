import { NextResponse } from 'next/server';
import { ObjectId } from 'mongodb';
import { getDb } from '@/app/lib/db';
import { requireAuth } from '@/app/lib/auth';
import { IUser } from '@/app/lib/models';

const MAX_SAMPLES = 5;
const MAX_SAMPLE_CHARS = 2000;

export async function GET(request: Request) {
  const { user, errorResponse } = await requireAuth(request);
  if (errorResponse || !user) return errorResponse!;

  try {
    const db = await getDb();
    if (!db) return NextResponse.json({ error: 'Database service unavailable.' }, { status: 503 });
    const doc = await db
      .collection<IUser>('users')
      .findOne({ _id: new ObjectId(user.userId) }, { projection: { writingSamples: 1 } });
    return NextResponse.json({ samples: doc?.writingSamples || [] });
  } catch (error) {
    console.error('Error reading writing samples:', error);
    return NextResponse.json({ error: 'Failed to read writing samples' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const { user, errorResponse } = await requireAuth(request);
  if (errorResponse || !user) return errorResponse!;

  try {
    const body = await request.json();
    if (!Array.isArray(body?.samples)) {
      return NextResponse.json({ error: 'samples must be an array of strings.' }, { status: 400 });
    }
    const samples = body.samples
      .filter((s: unknown): s is string => typeof s === 'string')
      .map((s: string) => s.trim().slice(0, MAX_SAMPLE_CHARS))
      .filter((s: string) => s.length > 0)
      .slice(0, MAX_SAMPLES);

    const db = await getDb();
    if (!db) return NextResponse.json({ error: 'Database service unavailable.' }, { status: 503 });
    await db
      .collection<IUser>('users')
      .updateOne({ _id: new ObjectId(user.userId) }, { $set: { writingSamples: samples, updatedAt: new Date() } });
    return NextResponse.json({ success: true, samples });
  } catch (error) {
    console.error('Error saving writing samples:', error);
    return NextResponse.json({ error: 'Failed to save writing samples' }, { status: 500 });
  }
}
