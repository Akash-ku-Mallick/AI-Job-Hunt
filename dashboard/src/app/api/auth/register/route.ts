import { NextResponse } from 'next/server';
import { getDb } from '@/app/lib/db';
import { hashPassword, createSessionTokens, setAuthCookies, isAdminHost } from '@/app/lib/auth';
import { IUser, sanitizeUser } from '@/app/lib/models';

export async function POST(request: Request) {
  if (isAdminHost(request)) {
    return NextResponse.json(
      { error: 'Public registration is disabled on the admin subdomain.' },
      { status: 403 }
    );
  }
  try {
    let body: any;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: 'Invalid email or password format' }, { status: 400 });
    }
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ error: 'Invalid email or password format' }, { status: 400 });
    }
    const { email, password } = body;
    // Optional profile fields: ignore anything that is not a string.
    const str = (v: unknown) => (typeof v === 'string' ? v : '');
    const name = str(body.name);
    const phone = str(body.phone);
    const location = str(body.location);
    const linkedin = str(body.linkedin);
    const github = str(body.github);

    if (typeof email !== 'string' || !email.trim() || typeof password !== 'string' || !password) {
      return NextResponse.json({ error: 'Invalid email or password format' }, { status: 400 });
    }

    if (!email.includes('@')) {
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
      userType: 'user', // strictly forced to 'user' on public signup
      analyticsConsent: true,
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

    const sanitizedUser = sanitizeUser(newUser);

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
      { error: 'An unexpected error occurred during registration.' },
      { status: 500 }
    );
  }
}
