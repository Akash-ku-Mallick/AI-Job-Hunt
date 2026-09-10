import { NextResponse } from 'next/server';
import { getDb } from '@/app/lib/db';
import { verifyPassword, createSessionTokens, setAuthCookies } from '@/app/lib/auth';
import { IUser } from '@/app/lib/models';

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { email, password } = body;

    if (!email || !password) {
      return NextResponse.json({ error: 'Email and password are required.' }, { status: 400 });
    }

    const db = await getDb();
    if (!db) {
      return NextResponse.json({ error: 'Database service unavailable.' }, { status: 503 });
    }

    const cleanEmail = email.toLowerCase().trim();
    const usersColl = db.collection<IUser>('users');

    const user = await usersColl.findOne({ email: cleanEmail });
    if (!user) {
      return NextResponse.json({ error: 'Invalid email or password.' }, { status: 401 });
    }

    if (!user.isActive) {
      return NextResponse.json({ error: 'Account is deactivated. Please contact support.' }, { status: 403 });
    }

    const passwordMatch = await verifyPassword(password, user.password);
    if (!passwordMatch) {
      return NextResponse.json({ error: 'Invalid email or password.' }, { status: 401 });
    }

    const userAgent = request.headers.get('user-agent') || 'Unknown';
    const ipAddress = request.headers.get('x-forwarded-for') || 'Unknown';

    const tokens = await createSessionTokens(user, userAgent, ipAddress);

    // Optional: Log login activity
    try {
      await db.collection('activity_logs').insertOne({
        userId: user._id,
        type: 'AUTH_LOGIN',
        title: 'User Authenticated',
        description: `User '${user.email}' logged in successfully.`,
        status: 'SUCCESS',
        tags: ['AUTH', 'LOGIN'],
        color: 'emerald',
        timestamp: new Date(),
        date_str: new Date().toISOString().split('T')[0]
      });
    } catch (actErr) {}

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

    const response = NextResponse.json({
      success: true,
      message: 'Login successful.',
      user: sanitizedUser,
      tokens
    });

    setAuthCookies(response, tokens);
    return response;
  } catch (error: any) {
    console.error('Login Error:', error);
    return NextResponse.json(
      { error: error.message || 'An unexpected error occurred during authentication.' },
      { status: 500 }
    );
  }
}
