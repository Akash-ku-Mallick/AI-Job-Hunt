import { NextResponse } from 'next/server';
import { getDb } from '@/app/lib/db';
import { verifyPassword, createSessionTokens, setAuthCookies, isAdminHost } from '@/app/lib/auth';
import { IUser, sanitizeUser } from '@/app/lib/models';
import { logAdminAction } from '@/app/lib/adminAudit';

export async function POST(request: Request) {
  try {
    let body: any;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: 'Invalid email or password format' }, { status: 400 });
    }
    const email = body?.email;
    const password = body?.password;

    if (typeof email !== 'string' || !email.trim() || typeof password !== 'string' || !password) {
      return NextResponse.json({ error: 'Invalid email or password format' }, { status: 400 });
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

    const adminHost = isAdminHost(request);
    if (adminHost && user.userType !== 'admin' && user.userType !== 'superadmin') {
      return NextResponse.json(
        { error: 'Admin privileges are required to sign in on the admin subdomain.' },
        { status: 403 }
      );
    }

    const userAgent = request.headers.get('user-agent') || 'Unknown';
    const ipAddress = request.headers.get('x-forwarded-for') || 'Unknown';

    const tokens = await createSessionTokens(user, userAgent, ipAddress);

    const now = new Date();
    try {
      await usersColl.updateOne(
        { _id: user._id },
        { $set: { lastLoginAt: now, lastActiveAt: now }, $inc: { loginCount: 1 } }
      );
      if (adminHost) {
        await logAdminAction({
          actorUserId: user._id,
          actorEmail: user.email,
          action: 'ADMIN_LOGIN',
          details: { userType: user.userType },
          ipAddress,
          userAgent,
        });
      }
      await db.collection('activity_logs').insertOne({
        userId: user._id,
        type: 'AUTH_LOGIN',
        title: adminHost ? 'Admin Authenticated' : 'User Authenticated',
        description: `User '${user.email}' logged in successfully.`,
        status: 'SUCCESS',
        tags: adminHost ? ['AUTH', 'ADMIN_LOGIN'] : ['AUTH', 'LOGIN'],
        color: 'emerald',
        timestamp: now,
        date_str: now.toISOString().split('T')[0]
      });
    } catch (actErr) {}

    const sanitizedUser = sanitizeUser({ ...user, lastLoginAt: now, lastActiveAt: now, loginCount: (user.loginCount || 0) + 1 });

    const response = NextResponse.json({
      success: true,
      message: 'Login successful.',
      user: sanitizedUser,
      tokens
    });

    setAuthCookies(response, tokens, { adminHost });
    return response;
  } catch (error: any) {
    console.error('Login Error:', error);
    return NextResponse.json(
      { error: 'An unexpected error occurred during authentication.' },
      { status: 500 }
    );
  }
}
