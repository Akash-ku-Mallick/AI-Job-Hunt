import { NextResponse } from 'next/server';
import { ObjectId } from 'mongodb';
import { getDb } from '@/app/lib/db';
import { requireAuth } from '@/app/lib/auth';
import { IUser } from '@/app/lib/models';

export async function GET(request: Request) {
  const { user: authUser, errorResponse } = await requireAuth(request);
  if (errorResponse) return errorResponse;

  try {
    const db = await getDb();
    if (!db) {
      return NextResponse.json({ error: 'Database service unavailable.' }, { status: 503 });
    }

    const usersColl = db.collection<IUser>('users');
    const user = await usersColl.findOne({ _id: new ObjectId(authUser!.userId), isActive: true });

    if (!user) {
      return NextResponse.json({ error: 'User not found or account deactivated.' }, { status: 404 });
    }

    const sanitizedUser = {
      _id: user._id!.toString(),
      email: user.email,
      userType: user.userType,
      name: user.name,
      phone: user.phone || '',
      location: user.location || '',
      linkedin: user.linkedin || '',
      github: user.github || '',
      isActive: user.isActive,
      createdAt: user.createdAt ? user.createdAt.toISOString() : new Date().toISOString(),
      updatedAt: user.updatedAt ? user.updatedAt.toISOString() : new Date().toISOString()
    };

    return NextResponse.json({
      success: true,
      user: sanitizedUser
    });
  } catch (error: any) {
    console.error('Me endpoint error:', error);
    return NextResponse.json({ error: error.message || 'Failed to fetch user profile.' }, { status: 500 });
  }
}
