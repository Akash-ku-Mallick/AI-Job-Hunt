import { NextResponse } from 'next/server';
import fs from 'fs';
import path from 'path';
import { ObjectId } from 'mongodb';
import { getDb } from '@/app/lib/db';
import { getAuthUser, requireAuth } from '@/app/lib/auth';
import { IUser } from '@/app/lib/models';

const configFilePath = path.join(process.cwd(), '..', 'profile_config.json');

export async function GET(request: Request) {
  const authCheck = await requireAuth(request);
  if (authCheck.errorResponse) return authCheck.errorResponse;

  try {
    const authUser = await getAuthUser(request);
    const db = await getDb();

    if (authUser && db) {
      const user = await db.collection<IUser>('users').findOne({ _id: new ObjectId(authUser.userId) });
      if (user) {
        return NextResponse.json({
          name: user.name || '',
          email: user.email || '',
          phone: user.phone || '',
          location: user.location || '',
          linkedin: user.linkedin || '',
          github: user.github || '',
          userType: user.userType || 'user',
          resume: user.resume || null
        });
      }
    }

    // Fallback to local profile_config.json if not authenticated or offline
    if (fs.existsSync(configFilePath)) {
      const fileContents = fs.readFileSync(configFilePath, 'utf8');
      const data = JSON.parse(fileContents);
      return NextResponse.json({ ...data, userType: 'user' });
    }

    return NextResponse.json({
      name: "",
      email: "",
      phone: "",
      location: "",
      linkedin: "",
      github: "",
      userType: "user"
    });
  } catch (error) {
    console.error('Error reading profile config:', error);
    return NextResponse.json({ error: 'Failed to read profile configuration' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const authCheck = await requireAuth(request);
  if (authCheck.errorResponse) return authCheck.errorResponse;

  try {
    const data = await request.json();
    const authUser = await getAuthUser(request);
    const db = await getDb();

    if (authUser && db) {
      await db.collection<IUser>('users').updateOne(
        { _id: new ObjectId(authUser.userId) },
        {
          $set: {
            name: data.name || '',
            email: (data.email || authUser.email).toLowerCase().trim(),
            phone: data.phone || '',
            location: data.location || '',
            linkedin: data.linkedin || '',
            github: data.github || '',
            updatedAt: new Date()
          }
        }
      );
    }

    // Sync to profile_config.json for CLI script compatibility
    try {
      fs.writeFileSync(configFilePath, JSON.stringify(data, null, 2), 'utf8');
    } catch (e) {}

    return NextResponse.json({ success: true, message: 'Profile updated successfully' });
  } catch (error) {
    console.error('Error writing profile config:', error);
    return NextResponse.json({ error: 'Failed to save profile configuration' }, { status: 500 });
  }
}
