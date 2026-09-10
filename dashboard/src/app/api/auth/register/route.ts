import { NextResponse } from 'next/server';
import { getDb } from '@/app/lib/db';
import { hashPassword, createSessionTokens, setAuthCookies } from '@/app/lib/auth';
import { IUser } from '@/app/lib/models';

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { email, password, name, phone, location, linkedin, github } = body;

    if (!email || !email.includes('@')) {
      return NextResponse.json({ error: 'A valid email address is required.' }, { status: 400 });
    }

    if (!password || typeof password !== 'string' || password.length < 6) {
      return NextResponse.json({ error: 'Password must be at least 6 characters long.' }, { status: 400 });
    }

    if (!name || !name.trim()) {
      return NextResponse.json({ error: 'Full name is required.' }, { status: 400 });
    }

    const db = await getDb();
    if (!db) {
      return NextResponse.json({ error: 'Database service unavailable.' }, { status: 503 });
    }

    const cleanEmail = email.toLowerCase().trim();
    const usersColl = db.collection<IUser>('users');

    const existingUser = await usersColl.findOne({ email: cleanEmail });
    if (existingUser) {
      return NextResponse.json({ error: 'An account with this email address already exists.' }, { status: 409 });
    }

    const hashedPassword = await hashPassword(password);
    const now = new Date();

    const newUser: IUser = {
      email: cleanEmail,
      password: hashedPassword,
      userType: 'user', // explicitly 'user' for now
      name: name.trim(),
      phone: phone?.trim() || '',
      location: location?.trim() || '',
      linkedin: linkedin?.trim() || '',
      github: github?.trim() || '',
      isActive: true,
      createdAt: now,
      updatedAt: now
    };

    const insertResult = await usersColl.insertOne(newUser as any);
    newUser._id = insertResult.insertedId;

    const userAgent = request.headers.get('user-agent') || 'Unknown';
    const ipAddress = request.headers.get('x-forwarded-for') || 'Unknown';

    // Issue access token and refresh token
    const tokens = await createSessionTokens(newUser, userAgent, ipAddress);

    const sanitizedUser = {
      _id: newUser._id.toString(),
      email: newUser.email,
      userType: newUser.userType,
      name: newUser.name,
      phone: newUser.phone,
      location: newUser.location,
      linkedin: newUser.linkedin,
      github: newUser.github,
      isActive: newUser.isActive,
      createdAt: newUser.createdAt.toISOString(),
      updatedAt: newUser.updatedAt.toISOString()
    };

    const response = NextResponse.json(
      {
        success: true,
        message: 'Account registered successfully.',
        user: sanitizedUser,
        tokens
      },
      { status: 201 }
    );

    setAuthCookies(response, tokens);
    return response;
  } catch (error: any) {
    console.error('Registration Error:', error);
    return NextResponse.json(
      { error: error.message || 'An unexpected error occurred during registration.' },
      { status: 500 }
    );
  }
}
