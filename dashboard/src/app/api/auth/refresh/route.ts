import { NextResponse } from 'next/server';
import { sanitizeUser } from '@/app/lib/models';
import { rotateRefreshToken, setAuthCookies, getRefreshTokenFromRequest, isAdminHost } from '@/app/lib/auth';

export async function POST(request: Request) {
  try {
    const adminHost = isAdminHost(request);
    let refreshToken: string | null = null;

    // 1. Try reading from request body
    try {
      const body = await request.json();
      if (body && typeof body.refreshToken === 'string' && body.refreshToken) {
        refreshToken = body.refreshToken;
      }
    } catch (e) {
      // Body may be empty if called via cookie
    }

    // 2. Try reading from host-appropriate cookies if not in body
    if (!refreshToken) {
      refreshToken = getRefreshTokenFromRequest(request);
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
    if (adminHost && user.userType !== 'admin' && user.userType !== 'superadmin') {
      return NextResponse.json({ error: 'Admin privileges required.' }, { status: 403 });
    }

    const sanitizedUser = sanitizeUser(user);

    const response = NextResponse.json({
      success: true,
      message: 'Token rotated successfully.',
      tokens,
      user: sanitizedUser
    });

    setAuthCookies(response, tokens, { adminHost });
    return response;
  } catch (error: any) {
    console.error('Refresh Error:', error);
    return NextResponse.json(
      { error: 'Token refresh failed.' },
      { status: 500 }
    );
  }
}
