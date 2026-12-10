import { NextResponse } from 'next/server';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { Collection, ObjectId } from 'mongodb';
import { getDb } from '@/app/lib/db';
import { requireAuth } from '@/app/lib/auth';
import { runPythonJson } from '@/app/lib/python';
import { uploadPdfBufferToCloudinary, deleteFromCloudinary } from '@/app/lib/cloudinary';

// AI tailoring + PDF render can take a while on a rate-limited Groq key
const TAILOR_TIMEOUT_MS = 180_000;
const MATCH_TIMEOUT_MS = 90_000;
// A tailored resume made for a JD this similar (cosine of JD embeddings) is reused as-is
const REUSE_SIMILARITY_THRESHOLD = 0.8;

interface TailoredResumeDoc {
  _id?: ObjectId;
  userId: ObjectId;
  jobId: ObjectId | null;          // jobs._id of the JD, when the job is in the DB
  referenceUrl: string;
  jobTitle: string;
  company: string;
  // JD context used for matching future JDs against this resume
  jdContext: string;
  jdKeys: string[];
  jdVector: number[];              // normalised embedding (BAAI/bge-small-en-v1.5)
  // The resume PDF in Cloudinary (may be shared by several jobs when reused)
  publicId: string;
  resumeUrl: string;
  format: string;
  bytes: number;
  filename: string;
  previewUrl: string;
  reusedFrom: { tailoredResumeId: ObjectId; jobTitle: string; company: string; referenceUrl: string } | null;
  similarity: number | null;
  createdAt: Date;
}

function toClient(doc: TailoredResumeDoc) {
  return {
    publicId: doc.publicId,
    filename: doc.filename,
    previewUrl: doc.previewUrl,
    createdAt: doc.createdAt.toISOString(),
    jobTitle: doc.jobTitle,
    company: doc.company,
    jdKeys: doc.jdKeys || [],
    reused: Boolean(doc.reusedFrom),
    similarity: doc.similarity ?? undefined,
    reusedFrom: doc.reusedFrom
      ? { jobTitle: doc.reusedFrom.jobTitle, company: doc.reusedFrom.company, referenceUrl: doc.reusedFrom.referenceUrl }
      : null,
  };
}

const dot = (a: number[], b: number[]) => a.reduce((sum, v, i) => sum + v * (b[i] ?? 0), 0);

const safePart = (s: string) => s.replace(/[^a-zA-Z0-9]+/g, '_').replace(/^_+|_+$/g, '');

/**
 * Attachment filename for a job: "<Name>_<Company>_Resume.pdf", or "<Name>_Resume.pdf" when the
 * company is unknown (the UI sends the placeholder "Company" when a scraper missed it).
 */
function resumeFilename(userName: string, company: string): string {
  const known = company && company.trim().toLowerCase() !== 'company';
  return [safePart(userName) || 'Resume', known ? safePart(company) : '', 'Resume'].filter(Boolean).join('_') + '.pdf';
}

/**
 * Keeps only the newest record per job. Jobs that reused an older resume of this job are
 * moved to the new file, so they never keep attaching a stale copy. A Cloudinary PDF is
 * deleted once no record uses it.
 */
async function removeOlderRecordsForJob(coll: Collection<TailoredResumeDoc>, userId: ObjectId, referenceUrl: string, keep: TailoredResumeDoc & { _id: ObjectId }) {
  if (!referenceUrl) return;
  const older = await coll.find({ userId, referenceUrl, _id: { $ne: keep._id } }).toArray();
  for (const old of older) {
    if (!keep.reusedFrom) {
      await coll.updateMany(
        { userId, 'reusedFrom.tailoredResumeId': old._id },
        {
          $set: {
            publicId: keep.publicId,
            resumeUrl: keep.resumeUrl,
            format: keep.format,
            bytes: keep.bytes,
            previewUrl: keep.previewUrl,
            'reusedFrom.tailoredResumeId': keep._id,
          },
        }
      );
    }
    await coll.deleteOne({ _id: old._id });
    const stillUsed = await coll.countDocuments({ publicId: old.publicId });
    if (!stillUsed) await deleteFromCloudinary(old.publicId);
  }
}

/** Latest tailored resume the logged-in user has for a job. */
export async function GET(request: Request) {
  const { user, errorResponse } = await requireAuth(request);
  if (errorResponse) return errorResponse;

  const referenceUrl = new URL(request.url).searchParams.get('referenceUrl') || '';
  if (!referenceUrl) return NextResponse.json({ tailoredResume: null });

  const db = await getDb();
  if (!db) return NextResponse.json({ error: 'Database service unavailable.' }, { status: 503 });

  const doc = await db
    .collection<TailoredResumeDoc>('tailored_resumes')
    .findOne({ userId: new ObjectId(user!.userId), referenceUrl }, { sort: { createdAt: -1 }, projection: { jdVector: 0 } });
  return NextResponse.json({ tailoredResume: doc ? toClient(doc as TailoredResumeDoc) : null });
}

/**
 * Returns a resume tailored to the JD. If the user already has one for a JD that is
 * >= 80% similar, that resume is reused (linked to this job) instead of generating a
 * new one, unless `force` is set. New ones are generated with the app's AI, rendered
 * to PDF and stored in Cloudinary.
 */
export async function POST(request: Request) {
  const { user, errorResponse } = await requireAuth(request);
  if (errorResponse) return errorResponse;

  const db = await getDb();
  if (!db) return NextResponse.json({ error: 'Database service unavailable.' }, { status: 503 });

  const body = await request.json().catch(() => ({}));
  const jobTitle = String(body.jobTitle || '').trim();
  const company = String(body.company || '').trim();
  const jobDescription = String(body.jobDescription || '').trim();
  const referenceUrl = String(body.referenceUrl || '').trim();
  const force = body.force === true;

  if (!jobTitle || !company) {
    return NextResponse.json({ error: 'Job title and company are required.' }, { status: 400 });
  }
  if (jobDescription.length < 50) {
    return NextResponse.json(
      { error: 'The job description is missing or too short to tailor a resume. Wait for the JD to finish loading.' },
      { status: 400 }
    );
  }

  const userId = new ObjectId(user!.userId);
  const coll = db.collection<TailoredResumeDoc>('tailored_resumes');
  const userDoc = await db.collection('users').findOne({ _id: userId }, { projection: { name: 1 } });
  const userName = String(userDoc?.name || '');
  const jobDoc = referenceUrl
    ? await db.collection('jobs').findOne({ userId, ReferenceURL: referenceUrl }, { projection: { _id: 1 } })
    : null;

  const stamp = `${Date.now()}_${Math.random().toString(36).slice(2)}`;
  const jobPath = path.join(os.tmpdir(), `tailor_job_${stamp}.json`);
  const outPath = path.join(os.tmpdir(), `tailored_resume_${stamp}.pdf`);

  try {
    fs.writeFileSync(jobPath, JSON.stringify({ title: jobTitle, company, description: jobDescription }), 'utf8');

    // 1. JD context, keys and embedding vector
    let jd = { context: '', keys: [] as string[], vector: [] as number[] };
    try {
      const match = await runPythonJson<{ success: boolean; context?: string; keys?: string[]; vector?: number[]; error?: string }>(
        ['jd_matcher.py', '--job-file', jobPath],
        MATCH_TIMEOUT_MS,
        user?.userId ? { JOB_HUNT_USER_ID: user.userId } : undefined
      );
      if (match.success) jd = { context: match.context || '', keys: match.keys || [], vector: match.vector || [] };
      else console.warn('JD matcher failed:', match.error);
    } catch (err) {
      console.warn('JD matcher failed:', err);
    }

    const baseRecord = {
      userId,
      jobId: (jobDoc?._id as ObjectId) || null,
      referenceUrl,
      jobTitle,
      company,
      jdContext: jd.context,
      jdKeys: jd.keys,
      jdVector: jd.vector,
      createdAt: new Date(),
    };

    // 2. Reuse a resume tailored to a sufficiently similar JD
    if (!force && jd.vector.length) {
      const candidates = await coll
        .find({ userId, referenceUrl: { $ne: referenceUrl }, 'jdVector.0': { $exists: true } })
        .toArray();
      let best: TailoredResumeDoc | null = null;
      let bestScore = 0;
      for (const c of candidates) {
        const score = dot(jd.vector, c.jdVector);
        if (score > bestScore) { best = c; bestScore = score; }
      }
      if (best && bestScore >= REUSE_SIMILARITY_THRESHOLD) {
        const source = best.reusedFrom
          ? best.reusedFrom
          : { tailoredResumeId: best._id!, jobTitle: best.jobTitle, company: best.company, referenceUrl: best.referenceUrl };
        const doc: TailoredResumeDoc = {
          ...baseRecord,
          publicId: best.publicId,
          resumeUrl: best.resumeUrl,
          format: best.format,
          bytes: best.bytes,
          filename: resumeFilename(userName, company),
          previewUrl: best.previewUrl,
          reusedFrom: source,
          similarity: Math.round(bestScore * 1000) / 1000,
        };
        const inserted = await coll.insertOne(doc);
        await removeOlderRecordsForJob(coll, userId, referenceUrl, { ...doc, _id: inserted.insertedId });
        return NextResponse.json({ success: true, reused: true, tailoredResume: toClient(doc) });
      }
    }

    // 3. Generate a new tailored resume
    const result = await runPythonJson<{ success: boolean; filename?: string; error?: string }>(
      ['tailor_resume.py', '--user-id', user!.userId, '--job-file', jobPath, '--out', outPath],
      TAILOR_TIMEOUT_MS
    );
    if (!result.success || !fs.existsSync(outPath)) {
      return NextResponse.json({ error: result.error || 'Could not generate the tailored resume.' }, { status: 422 });
    }

    const filename = resumeFilename(userName, company);
    const uploaded = await uploadPdfBufferToCloudinary(fs.readFileSync(outPath), filename, user!.userId, 'tailored_resumes');

    const doc: TailoredResumeDoc = {
      ...baseRecord,
      publicId: uploaded.publicId,
      resumeUrl: uploaded.url,
      format: uploaded.format,
      bytes: uploaded.bytes,
      filename,
      previewUrl: uploaded.previewUrl,
      reusedFrom: null,
      similarity: null,
    };
    const inserted = await coll.insertOne(doc);
    await removeOlderRecordsForJob(coll, userId, referenceUrl, { ...doc, _id: inserted.insertedId });

    try {
      await db.collection('activity_logs').insertOne({
        userId,
        type: 'TAILORED_RESUME_GENERATED',
        title: `Tailored resume: ${company}`,
        description: `Generated a resume tailored to '${jobTitle}' at ${company}.`,
        metadata: { jobTitle, company, referenceUrl, publicId: uploaded.publicId },
        status: 'SUCCESS',
        tags: ['RESUME', 'AI'],
        color: 'amber',
        timestamp: new Date(),
        date_str: new Date().toISOString().split('T')[0],
      });
    } catch {}

    return NextResponse.json({ success: true, reused: false, tailoredResume: toClient(doc) });
  } catch (error: any) {
    console.error('Tailored resume generation failed:', error);
    return NextResponse.json({ error: error?.message || 'Failed to generate the tailored resume.' }, { status: 500 });
  } finally {
    for (const p of [jobPath, outPath]) {
      try { fs.unlinkSync(p); } catch {}
    }
  }
}
