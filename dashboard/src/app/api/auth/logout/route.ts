import { NextResponse } from 'next/server';
import { revokeRefreshToken, clearAuthCookies, parseCookies } from '@/app/lib/auth';

export async function POST(request: Request) {
  try {
    let refreshToken: string | null = null;

    try {
      const body = await request.json();
      if (body && body.refreshToken) {
        refreshToken = body.refreshToken;
      }
    } catch (e) {}

    if (!refreshToken) {
      const cookieHeader = request.headers.get('cookie');
      const cookies = parseCookies(cookieHeader);
      refreshToken = cookies['refresh_token'] || cookies['refreshToken'] || null;
    }

    if (refreshToken) {
      await revokeRefreshToken(refreshToken);
    }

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
