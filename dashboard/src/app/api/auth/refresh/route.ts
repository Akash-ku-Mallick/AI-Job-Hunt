import { NextResponse } from 'next/server';
import { rotateRefreshToken, setAuthCookies, parseCookies } from '@/app/lib/auth';

export async function POST(request: Request) {
  try {
    let refreshToken: string | null = null;

    // 1. Try reading from request body
    try {
      const body = await request.json();
      if (body && body.refreshToken) {
        refreshToken = body.refreshToken;
      }
    } catch (e) {
      // Body may be empty if called via cookie
    }

    // 2. Try reading from cookies if not in body
    if (!refreshToken) {
      const cookieHeader = request.headers.get('cookie');
      const cookies = parseCookies(cookieHeader);
      refreshToken = cookies['refresh_token'] || cookies['refreshToken'] || null;
    }

    if (!refreshToken) {
      return NextResponse.json(
        { error: 'Refresh token is required.' },
        { status: 400 }
      );
    }

    const userAgent = request.headers.get('user-agent') || 'Unknown';
    const ipAddress = request.headers.get('x-forwarded-for') || 'Unknown';

    const result = await rotateRefreshToken(refreshToken, userAgent, ipAddress);
    if (!result) {
      return NextResponse.json(
        { error: 'Invalid, revoked, or expired refresh token. Please re-authenticate.' },
        { status: 401 }
      );
    }

    const { tokens, user } = result;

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
      message: 'Token rotated successfully.',
      tokens,
      user: sanitizedUser
    });

    setAuthCookies(response, tokens);
    return response;
  } catch (error: any) {
    console.error('Refresh Error:', error);
    return NextResponse.json(
      { error: error.message || 'Token refresh failed.' },
      { status: 500 }
    );
  }
}
