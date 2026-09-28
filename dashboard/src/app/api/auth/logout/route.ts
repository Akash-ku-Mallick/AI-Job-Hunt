import { NextResponse } from 'next/server';
import {
  revokeRefreshToken,
  revokeSession,
  getSidForRefreshToken,
  getAccessTokenFromRequest,
  verifyAccessToken,
  clearAuthCookies,
  parseCookies
} from '@/app/lib/auth';

export async function POST(request: Request) {
  try {
    let refreshToken: string | null = null;

    try {
      const body = await request.json();
      if (body && typeof body.refreshToken === 'string' && body.refreshToken) {
        refreshToken = body.refreshToken;
      }
    } catch (e) {}

    if (!refreshToken) {
      const cookies = parseCookies(request.headers.get('cookie'));
      refreshToken = cookies['refresh_token'] || cookies['refreshToken'] || null;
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

    clearAuthCookies(response);
    return response;
  } catch (error: any) {
    console.error('Logout Error:', error);
    const response = NextResponse.json({ success: true, message: 'Logged out.' });
    clearAuthCookies(response);
    return response;
  }
}
