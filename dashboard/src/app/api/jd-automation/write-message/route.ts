import { NextResponse } from 'next/server';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { requireAuth } from '@/app/lib/auth';
import { runPythonJson } from '@/app/lib/python';

const KINDS = ['email', 'followup', 'linkedin_note', 'inmail', 'whatsapp', 'reply', 'subjects'] as const;

interface WriteMessageResult {
  success: boolean;
  subject?: string;
  subjects?: { angle: string; subject: string }[];
  body?: string;
  archetype?: string;
  pair?: { requirement: string; achievement: string };
  source?: 'ai' | 'repaired' | 'template';
  checks?: string[];
  error?: string;
}

/**
 * POST /api/jd-automation/write-message
 * Writes one outreach message (or 4 subject line options when kind === 'subjects') with outreach_writer.py.
 * Body: { kind, title, company, description?, research?, recruiter?: {name,title}, previous?: {subject,body,sentAt}, currentDraft?, currentSubject? }
 */
export async function POST(request: Request) {
  const { user, errorResponse } = await requireAuth(request);
  if (errorResponse || !user) return errorResponse!;

  let jobFile = '';
  try {
    const b = await request.json();
    if (!KINDS.includes(b?.kind)) {
      return NextResponse.json({ error: `kind must be one of ${KINDS.join(', ')}.` }, { status: 400 });
    }
    if (!b.title && !b.company) {
      return NextResponse.json({ error: 'title or company is required.' }, { status: 400 });
    }

    const payload = {
      title: String(b.title || ''),
      company: String(b.company || ''),
      description: String(b.description || '').slice(0, 8000),
      research: String(b.research || '').slice(0, 2000),
      recruiter: b.recruiter && typeof b.recruiter === 'object'
        ? { name: String(b.recruiter.name || ''), title: String(b.recruiter.title || '') }
        : null,
      previous: b.previous && typeof b.previous === 'object' ? b.previous : null,
      currentDraft: String(b.currentDraft || '').slice(0, 6000),
      currentSubject: String(b.currentSubject || '').slice(0, 300),
    };
    jobFile = path.join(os.tmpdir(), `outreach_job_${Date.now()}_${Math.random().toString(36).slice(2)}.json`);
    fs.writeFileSync(jobFile, JSON.stringify(payload), 'utf8');

    const result = await runPythonJson<WriteMessageResult>(
      ['outreach_writer.py', '--kind', b.kind, '--user-id', user.userId, '--job-file', jobFile],
      120_000
    );
    if (!result.success) {
      return NextResponse.json({ error: result.error || 'Could not write the message.' }, { status: 500 });
    }
    return NextResponse.json(result);
  } catch (error) {
    console.error('Error in write-message API:', error);
    return NextResponse.json({ error: (error instanceof Error && error.message) ||'Could not write the message.' }, { status: 500 });
  } finally {
    if (jobFile) {
      try { fs.unlinkSync(jobFile); } catch {}
    }
  }
}
