import { requireAuth } from '@/app/lib/auth';
import { NextResponse } from 'next/server';
import { getDb } from '@/app/lib/db';
import { ObjectId } from 'mongodb';
import path from 'path';
import fs from 'fs';

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const authCheck = await requireAuth(request);
  if (authCheck.errorResponse) return authCheck.errorResponse;

  try {
    const { id } = await params;
    const { prompt } = await request.json();

    if (!prompt) {
      return NextResponse.json({ error: 'Prompt instruction is required.' }, { status: 400 });
    }

    const db = await getDb();
    let record: any = null;

    if (db) {
      try {
        const query: any = ObjectId.isValid(id) ? { _id: new ObjectId(id) } : { _id: id };
        record = await db.collection('referrals').findOne(query);
      } catch (e) {}
    }

    const rootDir = path.join(process.cwd(), '..');
    const jsonPath = path.join(rootDir, 'frontend_referrals.json');
    let localRecords: any[] = [];
    if (fs.existsSync(jsonPath)) {
      try {
        localRecords = JSON.parse(fs.readFileSync(jsonPath, 'utf-8'));
      } catch (e) {}
    }

    if (!record) {
      record = localRecords.find((item: any) => String(item._id) === String(id));
    }

    if (!record) {
      return NextResponse.json({ error: 'Referral record not found.' }, { status: 404 });
    }

    record._id = String(record._id);

    const ollamaUrl = process.env.OLLAMA_URL || process.env.OLLAMA_HOST || 'http://localhost:11434';
    const model = process.env.OLLAMA_MODEL || 'llama3.2';

    const systemPrompt = `You are an expert career strategist and executive referral copywriter.
The user is asking you to refine or update an existing referral pitch message for a target job referral.
Analyze the existing pitch, JD context, referee profile, and the user's specific feedback or follow-up prompt.

Return ONLY a valid JSON object with the following structure:
{
  "revisedPitch": "the updated referral pitch message text",
  "assistantResponse": "a brief 1-2 sentence response to the user explaining what you updated",
  "suggestedPrompts": ["list of 3 new quick prompt pill ideas"]
}`;

    const userMessage = `
Existing Pitch:
${record.currentPitch}

User Prompt / Refinement Command:
${prompt}

Referee Name: ${record.refereeProfile?.name || 'Contact'}
Company: ${record.company}
Status: ${record.status}
`;

    let revisedPitch = record.currentPitch;
    let assistantResponse = `Updated the pitch according to: "${prompt}"`;
    let suggestedPrompts = [
      "Make the feedback more concise",
      "Use a more professional recommendation",
      "Highlight technical problem-solving capabilities"
    ];

    try {
      const ollamaRes = await fetch(`${ollamaUrl.replace(/\/$/, '')}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model,
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userMessage }
          ],
          format: 'json',
          stream: false
        })
      });

      if (ollamaRes.ok) {
        const resData = await ollamaRes.json();
        const content = resData?.message?.content || '{}';
        const parsed = JSON.parse(content);
        if (parsed.revisedPitch) revisedPitch = parsed.revisedPitch;
        if (parsed.assistantResponse) assistantResponse = parsed.assistantResponse;
        if (Array.isArray(parsed.suggestedPrompts)) suggestedPrompts = parsed.suggestedPrompts;
      }
    } catch (llmErr) {
      revisedPitch = `${record.currentPitch}\n\n[Note: Tailored for instruction: ${prompt}]`;
    }

    if (!record.chatHistory) record.chatHistory = [];
    record.chatHistory.push({
      role: 'user',
      content: prompt,
      timestamp: new Date().toISOString()
    });
    record.chatHistory.push({
      role: 'assistant',
      content: assistantResponse,
      timestamp: new Date().toISOString()
    });

    record.currentPitch = revisedPitch;
    record.suggestedPrompts = suggestedPrompts;
    record.updatedAt = new Date().toISOString();

    // Save to Mongo
    if (db) {
      try {
        const mongoDoc = { ...record };
        if (ObjectId.isValid(id)) mongoDoc._id = new ObjectId(id);
        const filterQ: any = ObjectId.isValid(id) ? { _id: new ObjectId(id) } : { _id: id };
        await db.collection('referrals').replaceOne(filterQ, mongoDoc, { upsert: true });
      } catch (e) {}
    }

    // Save to local JSON file
    const localIdx = localRecords.findIndex((item: any) => String(item._id) === String(id));
    if (localIdx !== -1) {
      localRecords[localIdx] = record;
    } else {
      localRecords.unshift(record);
    }
    fs.writeFileSync(jsonPath, JSON.stringify(localRecords, null, 2), 'utf-8');

    return NextResponse.json({
      success: true,
      referral: record,
      assistantResponse,
      revisedPitch
    });

  } catch (error: any) {
    console.error('Error refining referral:', error);
    return NextResponse.json({ error: error.message || 'Failed to refine referral pitch.' }, { status: 500 });
  }
}
