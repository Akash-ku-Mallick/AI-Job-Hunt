import { requireAuth } from '@/app/lib/auth';
import { NextResponse } from 'next/server';
import { getDb } from '@/app/lib/db';
import { DEFAULT_SYSTEM_PROMPT } from '@/app/lib/defaultPrompt';

export async function GET(request: Request) {
  const authCheck = await requireAuth(request);
  if (authCheck.errorResponse) return authCheck.errorResponse;

  try {
    const db = await getDb();
    if (!db) {
      // MongoDB disconnected fallback
      return NextResponse.json({
        success: true,
        prompt: DEFAULT_SYSTEM_PROMPT,
        isFallback: true
      });
    }

    const doc = await db.collection('system_configs').findOne({ key: 'email_refine_prompt' });
    if (doc && doc.value && (doc.value.includes("Output ONLY the updated email body.") || /5Bix|DICOM|Paragraph 1: Application intent/.test(doc.value))) {
      // Auto-migrate legacy prompt to the structure-preserving one
      await db.collection('system_configs').updateOne(
        { key: 'email_refine_prompt' },
        { $set: { value: DEFAULT_SYSTEM_PROMPT } }
      );
      return NextResponse.json({
        success: true,
        prompt: DEFAULT_SYSTEM_PROMPT
      });
    }

    return NextResponse.json({
      success: true,
      prompt: doc?.value || DEFAULT_SYSTEM_PROMPT
    });
  } catch (error: any) {
    console.error("Error fetching system prompt config:", error);
    return NextResponse.json({ error: error.message || "Failed to read system prompt config" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const authCheck = await requireAuth(request);
  if (authCheck.errorResponse) return authCheck.errorResponse;

  try {
    const { prompt } = await request.json();
    if (typeof prompt !== 'string') {
      return NextResponse.json({ error: "Invalid prompt format" }, { status: 400 });
    }

    const db = await getDb();
    if (!db) {
      return NextResponse.json({ error: "MongoDB database is offline/disconnected. Cannot save settings." }, { status: 503 });
    }

    await db.collection('system_configs').updateOne(
      { key: 'email_refine_prompt' },
      { $set: { value: prompt.trim() } },
      { upsert: true }
    );

    return NextResponse.json({
      success: true,
      message: "AI Refine system prompt saved successfully!"
    });
  } catch (error: any) {
    console.error("Error saving system prompt config:", error);
    return NextResponse.json({ error: error.message || "Failed to save system prompt config" }, { status: 500 });
  }
}
