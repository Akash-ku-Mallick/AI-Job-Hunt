import { NextResponse } from 'next/server';
import fs from 'fs';
import path from 'path';
import { ObjectId } from 'mongodb';
import { getDb } from '@/app/lib/db';
import { getAuthUser } from '@/app/lib/auth';
import { IUser } from '@/app/lib/models';
import { uploadPdfBufferToCloudinary, deleteFromCloudinary } from '@/app/lib/cloudinary';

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

    // Update user record in MongoDB
    await usersColl.updateOne(
      { _id: new ObjectId(authUser.userId) },
      {
        $set: {
          resume: resumeData,
          updatedAt: new Date()
        }
      }
    );

    // Sync to local workspace 'my_resume.pdf' for CLI Python scrapers / doc_generator compatibility
    try {
      const rootResumePath = path.join(process.cwd(), '..', 'my_resume.pdf');
      fs.writeFileSync(rootResumePath, buffer);
    } catch (fsErr) {
      console.warn('Could not sync uploaded resume to local my_resume.pdf:', fsErr);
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
      message: 'Resume successfully uploaded to Cloudinary.',
      resume: resumeData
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
        $unset: { resume: "" },
        $set: { updatedAt: new Date() }
      }
    );

    return NextResponse.json({ success: true, message: 'Resume removed successfully.' });
  } catch (error: any) {
    console.error('Error deleting resume:', error);
    return NextResponse.json({ error: 'Failed to delete resume.' }, { status: 500 });
  }
}
