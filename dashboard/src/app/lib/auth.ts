import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { ObjectId } from 'mongodb';
import { NextResponse } from 'next/server';
import { getDb } from './db';
import { IUser, IAuthTokens, IRefreshToken } from './models';

const JWT_SECRET = process.env.JWT_SECRET || 'ai_job_hunt_access_secret_key_2026_super_secure_hash';
const JWT_REFRESH_SECRET = process.env.JWT_REFRESH_SECRET || 'ai_job_hunt_refresh_secret_key_2026_super_secure_hash';

export interface AuthPayload {
  userId: string;
  email: string;
  userType: 'user';
}

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, 10);
}

export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

export function signAccessToken(payload: AuthPayload): string {
  return jwt.sign(payload, JWT_SECRET, { expiresIn: '1h' });
}

export function signRefreshToken(payload: AuthPayload): string {
  return jwt.sign(payload, JWT_REFRESH_SECRET, { expiresIn: '30d' });
}

export function verifyAccessToken(token: string): AuthPayload | null {
  try {
    return jwt.verify(token, JWT_SECRET) as AuthPayload;
  } catch (error) {
    return null;
  }
}

export function verifyRefreshToken(token: string): AuthPayload | null {
  try {
    return jwt.verify(token, JWT_REFRESH_SECRET) as AuthPayload;
  } catch (error) {
    return null;
  }
}

export async function createSessionTokens(
  user: IUser,
  userAgent?: string,
  ipAddress?: string
): Promise<IAuthTokens> {
  const userIdStr = user._id ? user._id.toString() : '';
  const payload: AuthPayload = {
    userId: userIdStr,
    email: user.email.toLowerCase().trim(),
    userType: 'user'
  };

  const accessToken = signAccessToken(payload);
  const refreshToken = signRefreshToken(payload);

  const db = await getDb();
  if (db && user._id) {
    const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000); // 30 days
    const tokenDoc: IRefreshToken = {
      userId: new ObjectId(user._id),
      token: refreshToken,
      expiresAt,
      revoked: false,
      userAgent: userAgent || 'Unknown Client',
      ipAddress: ipAddress || 'Unknown IP',
      createdAt: new Date()
    };
    await db.collection<IRefreshToken>('refresh_tokens').insertOne(tokenDoc as any);
  }

  return {
    accessToken,
    refreshToken,
    expiresIn: 3600 // 1 hour in seconds
  };
}

export async function rotateRefreshToken(
  oldRefreshToken: string,
  userAgent?: string,
  ipAddress?: string
): Promise<{ tokens: IAuthTokens; user: IUser } | null> {
  const payload = verifyRefreshToken(oldRefreshToken);
  if (!payload) {
    return null;
  }

  const db = await getDb();
  if (!db) {
    return null;
  }

  const tokensColl = db.collection<IRefreshToken>('refresh_tokens');
  const existingToken = await tokensColl.findOne({
    token: oldRefreshToken,
    revoked: false
  });

  if (!existingToken || existingToken.expiresAt < new Date()) {
    return null;
  }

  // Revoke the old token
  await tokensColl.updateOne(
    { _id: existingToken._id },
    { $set: { revoked: true, revokedAt: new Date() } }
  );

  // Fetch the user
  const usersColl = db.collection<IUser>('users');
  const user = await usersColl.findOne({ _id: new ObjectId(payload.userId), isActive: true });
  if (!user) {
    return null;
  }

  // Generate new tokens
  const newTokens = await createSessionTokens(user, userAgent, ipAddress);
  return { tokens: newTokens, user };
}

export async function revokeRefreshToken(token: string): Promise<boolean> {
  const db = await getDb();
  if (!db || !token) return false;
  const result = await db.collection('refresh_tokens').updateOne(
    { token },
    { $set: { revoked: true, revokedAt: new Date() } }
  );
  return result.modifiedCount > 0;
}

export function parseCookies(cookieHeader: string | null): Record<string, string> {
  const list: Record<string, string> = {};
  if (!cookieHeader) return list;
  cookieHeader.split(';').forEach((cookie) => {
    let [name, ...rest] = cookie.split('=');
    name = name?.trim();
    if (!name) return;
    const value = rest.join('=').trim();
    list[name] = decodeURIComponent(value);
  });
  return list;
}

export async function getAuthUser(request: Request): Promise<AuthPayload | null> {
  // 1. Check Authorization header
  const authHeader = request.headers.get('authorization') || request.headers.get('Authorization');
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.substring(7).trim();
    const payload = verifyAccessToken(token);
    if (payload) return payload;
  }

  // 2. Check cookies
  const cookieHeader = request.headers.get('cookie');
  const cookies = parseCookies(cookieHeader);
  const tokenFromCookie = cookies['access_token'] || cookies['accessToken'];
  if (tokenFromCookie) {
    const payload = verifyAccessToken(tokenFromCookie);
    if (payload) return payload;
  }

  return null;
}

export async function requireAuth(request: Request): Promise<{
  user: AuthPayload | null;
  errorResponse: NextResponse | null;
}> {
  const user = await getAuthUser(request);
  if (!user) {
    return {
      user: null,
      errorResponse: NextResponse.json(
        { error: 'Unauthorized', message: 'Valid session token required. Please authenticate.' },
        { status: 401 }
      )
    };
  }
  return { user, errorResponse: null };
}

export function setAuthCookies(response: NextResponse, tokens: IAuthTokens): void {
  // Set access token cookie (1 hour)
  response.cookies.set('access_token', tokens.accessToken, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    maxAge: 3600,
    path: '/'
  });

  // Set refresh token cookie (30 days)
  response.cookies.set('refresh_token', tokens.refreshToken, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    maxAge: 30 * 24 * 60 * 60,
    path: '/'
  });
}

export function clearAuthCookies(response: NextResponse): void {
  response.cookies.set('access_token', '', {
    httpOnly: true,
    sameSite: 'lax',
    maxAge: 0,
    path: '/'
  });
  response.cookies.set('refresh_token', '', {
    httpOnly: true,
    sameSite: 'lax',
    maxAge: 0,
    path: '/'
  });
}
