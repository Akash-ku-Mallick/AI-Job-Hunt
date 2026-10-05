import { NextResponse } from 'next/server';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { ObjectId } from 'mongodb';
import { getDb } from '@/app/lib/db';
import { getAuthUser } from '@/app/lib/auth';
import { IUser } from '@/app/lib/models';
import { uploadPdfBufferToCloudinary, deleteFromCloudinary } from '@/app/lib/cloudinary';
import { runPythonJson } from '@/app/lib/python';

/**
 * Runs resume_context.py (the app's AI) on the uploaded PDF and returns the candidate
 * profile string, or null when no text could be extracted.
 */
async function buildResumeContext(buffer: Buffer): Promise<{ context: string; source: 'ai' | 'raw_text'; text: string } | null> {
  const tmpPath = path.join(os.tmpdir(), `resume_${Date.now()}_${Math.random().toString(36).slice(2)}.pdf`);
  try {
    fs.writeFileSync(tmpPath, buffer);
    const result = await runPythonJson<{ success: boolean; context?: string; source?: 'ai' | 'raw_text'; text?: string; error?: string }>(
      ['resume_context.py', '--pdf', tmpPath]
    );
    if (result.success && result.context) {
      return { context: result.context, source: result.source === 'ai' ? 'ai' : 'raw_text', text: result.text || '' };
    }
    console.warn('Resume context not generated:', result.error);
  } catch (err) {
    console.warn('Resume context generation failed:', err);
  } finally {
    try { fs.unlinkSync(tmpPath); } catch {}
  }
  return null;
}

export async function POST(request: Request) {
  try {
    const authUser = await getAuthUser(request);
    if (!authUser) {
      return NextResponse.json({ error: 'Unauthorized. Please log in.' }, { status: 401 });
    }

    const db = await getDb();
    if (!db) {
      return NextResponse.json({ error: 'Database service unavailable.' }, { status: 503 });
    }

    const formData = await request.formData();
    const file = formData.get('file') as File | null;

    if (!file) {
      return NextResponse.json({ error: 'No resume PDF file uploaded.' }, { status: 400 });
    }

    const isPdf = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
    if (!isPdf) {
      return NextResponse.json({ error: 'Invalid file format. Only PDF files are supported.' }, { status: 400 });
    }

    // Maximum 15 MB limit
    const MAX_SIZE = 15 * 1024 * 1024;
    if (file.size > MAX_SIZE) {
      return NextResponse.json({ error: 'File size exceeds the 15 MB limit.' }, { status: 400 });
    }

    const bytes = await file.arrayBuffer();
    const buffer = Buffer.from(bytes);

    // Check for previous resume to cleanup Cloudinary asset
    const usersColl = db.collection<IUser>('users');
    const existingUser = await usersColl.findOne({ _id: new ObjectId(authUser.userId) });

    if (existingUser?.resume?.publicId) {
      try {
        await deleteFromCloudinary(existingUser.resume.publicId);
      } catch (cleanupErr) {
        console.warn('Could not remove previous Cloudinary asset:', cleanupErr);
      }
    }

    // Upload new resume to Cloudinary
    const resumeData = await uploadPdfBufferToCloudinary(buffer, file.name, authUser.userId);

    // Build the AI resume context once, so job matching never re-downloads the PDF
    const resumeContext = await buildResumeContext(buffer);

    // Update user record in MongoDB
    const now = new Date();
    await usersColl.updateOne(
      { _id: new ObjectId(authUser.userId) },
      {
        $set: {
          resume: resumeData,
          ...(resumeContext
            ? {
                resumeContext: resumeContext.context,
                resumeContextSource: resumeContext.source,
                resumeContextUpdatedAt: now,
                // Full text for tailoring resumes to a JD without re-downloading the PDF
                resumeText: resumeContext.text,
                resumeTextUpdatedAt: now
              }
            : {}),
          updatedAt: now
        },
        // A stale context from the previous resume must not outlive it
        ...(resumeContext ? {} : { $unset: { resumeContext: '', resumeContextSource: '', resumeContextUpdatedAt: '', resumeText: '', resumeTextUpdatedAt: '' } })
      }
    );

    // Sync to local workspace 'my_resume.pdf' for CLI Python scrapers / doc_generator compatibility.
    // That file is the primary account's master CV, so other users' uploads must not overwrite it.
    const primaryUser = await usersColl.findOne({}, { projection: { _id: 1 } });
    if (primaryUser?._id?.toString() === authUser.userId) {
      try {
        const rootResumePath = path.join(process.cwd(), '..', 'my_resume.pdf');
        fs.writeFileSync(rootResumePath, buffer);
      } catch (fsErr) {
        console.warn('Could not sync uploaded resume to local my_resume.pdf:', fsErr);
      }
    }

    // Log activity
    try {
      await db.collection('activity_logs').insertOne({
        userId: new ObjectId(authUser.userId),
        type: 'RESUME_UPLOAD',
        title: 'Resume Uploaded to Cloudinary',
        description: `Uploaded '${file.name}' (${Math.round(file.size / 1024)} KB) to Cloudinary.`,
        status: 'SUCCESS',
        tags: ['RESUME', 'CLOUDINARY'],
        color: 'cyan',
        timestamp: new Date(),
        date_str: new Date().toISOString().split('T')[0]
      });
    } catch (actErr) {}

    return NextResponse.json({
      success: true,
      message: resumeContext
        ? 'Resume uploaded and analysed.'
        : 'Resume uploaded, but its text could not be analysed.',
      resume: resumeData,
      resumeContext: resumeContext?.context || '',
      resumeContextUpdatedAt: resumeContext ? now.toISOString() : undefined
    });
  } catch (error: any) {
    console.error('Error uploading resume to Cloudinary:', error);
    return NextResponse.json(
      { error: error?.message || 'Failed to upload resume to Cloudinary.' },
      { status: 500 }
    );
  }
}

export async function DELETE(request: Request) {
  try {
    const authUser = await getAuthUser(request);
    if (!authUser) {
      return NextResponse.json({ error: 'Unauthorized.' }, { status: 401 });
    }

    const db = await getDb();
    if (!db) {
      return NextResponse.json({ error: 'Database service unavailable.' }, { status: 503 });
    }

    const usersColl = db.collection<IUser>('users');
    const user = await usersColl.findOne({ _id: new ObjectId(authUser.userId) });

    if (user?.resume?.publicId) {
      await deleteFromCloudinary(user.resume.publicId);
    }

    await usersColl.updateOne(
      { _id: new ObjectId(authUser.userId) },
      {
        $unset: { resume: "", resumeContext: "", resumeContextSource: "", resumeContextUpdatedAt: "", resumeText: "", resumeTextUpdatedAt: "" },
        $set: { updatedAt: new Date() }
      }
    );

    return NextResponse.json({ success: true, message: 'Resume removed successfully.' });
  } catch (error: any) {
    console.error('Error deleting resume:', error);
    return NextResponse.json({ error: 'Failed to delete resume.' }, { status: 500 });
  }
}
