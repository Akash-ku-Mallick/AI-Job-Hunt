import { NextResponse } from 'next/server';
import {
  revokeRefreshToken,
  revokeSession,
  getSidForRefreshToken,
  getAccessTokenFromRequest,
  getRefreshTokenFromRequest,
  isAdminHost,
  verifyAccessToken,
  clearAuthCookies,
} from '@/app/lib/auth';

export async function POST(request: Request) {
  const adminHost = isAdminHost(request);
  try {
    let refreshToken: string | null = null;

    try {
      const body = await request.json();
      if (body && typeof body.refreshToken === 'string' && body.refreshToken) {
        refreshToken = body.refreshToken;
      }
    } catch (e) {}

    if (!refreshToken) {
      refreshToken = getRefreshTokenFromRequest(request);
    }

    // Collect the session ids to end: from the access token (even if expired) and the refresh token.
    const sids = new Set<string>();
    const accessToken = getAccessTokenFromRequest(request);
    if (accessToken) {
      const payload = verifyAccessToken(accessToken, { ignoreExpiration: true });
      if (payload?.sid) sids.add(payload.sid);
    }
    if (refreshToken) {
      // These two don't depend on each other's result - run concurrently
      // instead of sequentially awaiting each DB round trip.
      const [sid] = await Promise.all([
        getSidForRefreshToken(refreshToken),
        revokeRefreshToken(refreshToken) // Covers legacy tokens without a sid.
      ]);
      if (sid) sids.add(sid);
    }
    await Promise.all(Array.from(sids).map((sid) => revokeSession(sid)));

    const response = NextResponse.json({
      success: true,
      message: 'Logged out successfully.'
    });

    clearAuthCookies(response, { adminHost });
    return response;
  } catch (error: any) {
    console.error('Logout Error:', error);
    const response = NextResponse.json({ success: true, message: 'Logged out.' });
    clearAuthCookies(response, { adminHost });
    return response;
  }
}
