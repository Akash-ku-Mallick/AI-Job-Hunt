import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { randomUUID } from 'crypto';
import { Db, ObjectId } from 'mongodb';
import { NextResponse } from 'next/server';
import { getDb } from './db';
import { IUser, IAuthTokens, IRefreshToken, UserType } from './models';

/**
 * JWT secrets must come from the environment. There is deliberately no fallback:
 * a hardcoded default would let anyone who has read the source forge tokens.
 */
function getJwtSecret(name: 'JWT_SECRET' | 'JWT_REFRESH_SECRET'): string {
  const value = process.env[name];
  if (!value || !value.trim()) {
    throw new Error(
      `${name} is not set. Define ${name} in dashboard/.env (or the server environment) before starting the dashboard.`
    );
  }
  return value;
}

export interface AuthPayload {
  userId: string;
  email: string;
  userType: UserType;
  /** Session id (see refresh_tokens.sid). Missing on tokens issued before session revocation existed. */
  sid?: string;
}

export function getAdminSubdomainPrefix(): string {
  return (process.env.ADMIN_SUBDOMAIN_PREFIX || 'admin').trim().toLowerCase() || 'admin';
}

export function isAdminHost(request: Request): boolean {
  const rawHost =
    request.headers.get('x-forwarded-host') ||
    request.headers.get('host') ||
    '';
  const hostname = rawHost.split(',')[0].trim().split(':')[0].toLowerCase();
  if (!hostname) return false;
  const prefix = getAdminSubdomainPrefix();
  return hostname.startsWith(`${prefix}.`);
}

export function getAuthCookieNames(adminHost: boolean) {
  return adminHost
    ? { access: 'admin_access_token', refresh: 'admin_refresh_token' }
    : { access: 'access_token', refresh: 'refresh_token' };
}

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, 10);
}

export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

function normalizeUserType(raw: unknown): UserType {
  return raw === 'admin' || raw === 'superadmin' ? raw : 'user';
}

function toPayload(raw: unknown): AuthPayload {
  const decoded = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const payload: AuthPayload = {
    userId: String(decoded.userId ?? ''),
    email: String(decoded.email ?? ''),
    userType: normalizeUserType(decoded.userType),
  };
  if (typeof decoded.sid === 'string' && decoded.sid) payload.sid = decoded.sid;
  return payload;
}

export function signAccessToken(payload: AuthPayload): string {
  return jwt.sign(toPayload(payload), getJwtSecret('JWT_SECRET'), { expiresIn: '1h' });
}

export function signRefreshToken(payload: AuthPayload): string {
  // jti keeps two refresh tokens minted in the same second for the same session distinct.
  return jwt.sign(toPayload(payload), getJwtSecret('JWT_REFRESH_SECRET'), {
    expiresIn: '30d',
    jwtid: randomUUID(),
  });
}

export function verifyAccessToken(token: string, options: { ignoreExpiration?: boolean } = {}): AuthPayload | null {
  const secret = getJwtSecret('JWT_SECRET');
  try {
    return toPayload(jwt.verify(token, secret, { ignoreExpiration: !!options.ignoreExpiration }));
  } catch {
    return null;
  }
}

export function verifyRefreshToken(token: string): AuthPayload | null {
  const secret = getJwtSecret('JWT_REFRESH_SECRET');
  try {
    return toPayload(jwt.verify(token, secret));
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Session revocation
// ---------------------------------------------------------------------------

/** Positive ("still active") lookups are cached briefly; revocations are cached forever in-process. */
const SESSION_CACHE_TTL_MS = 10_000;
const SESSION_CACHE_MAX = 5_000;
const sessionCache = new Map<string, { revoked: boolean; checkedAt: number }>();
let sidIndexEnsured = false;

async function ensureSidIndex(db: Db) {
  if (sidIndexEnsured) return;
  sidIndexEnsured = true;
  try {
    await db.collection('refresh_tokens').createIndex({ sid: 1 });
  } catch (e) {
    console.warn('Could not ensure refresh_tokens.sid index:', (e as Error)?.message);
  }
}

function rememberSession(sid: string, revoked: boolean) {
  if (sessionCache.size >= SESSION_CACHE_MAX) sessionCache.clear();
  sessionCache.set(sid, { revoked, checkedAt: Date.now() });
}

/** True when the session was ended by logout. Single indexed lookup, cached ≤ 10 s. */
export async function isSessionRevoked(sid: string): Promise<boolean> {
  const cached = sessionCache.get(sid);
  if (cached && (cached.revoked || Date.now() - cached.checkedAt < SESSION_CACHE_TTL_MS)) {
    return cached.revoked;
  }
  const db = await getDb();
  if (!db) return false; // No DB: nothing to check against (single-user local mode).
  try {
    await ensureSidIndex(db);
    const hit = await db
      .collection<IRefreshToken>('refresh_tokens')
      .findOne({ sid, sessionRevoked: true }, { projection: { _id: 1 } });
    const revoked = !!hit;
    rememberSession(sid, revoked);
    return revoked;
  } catch (e) {
    console.error('Session revocation lookup failed:', (e as Error)?.message);
    return true; // Fail closed, but don't cache the failure.
  }
}

/** Ends a session: all refresh tokens of that sid are revoked and its access tokens stop working. */
export async function revokeSession(sid: string): Promise<void> {
  if (!sid) return;
  rememberSession(sid, true); // Takes effect in this process immediately.
  const db = await getDb();
  if (!db) return;
  await db.collection<IRefreshToken>('refresh_tokens').updateMany(
    { sid },
    { $set: { revoked: true, sessionRevoked: true, revokedAt: new Date() } }
  );
}

export async function createSessionTokens(
  user: IUser,
  userAgent?: string,
  ipAddress?: string,
  existingSid?: string
): Promise<IAuthTokens> {
  const userIdStr = user._id ? user._id.toString() : '';
  const sid = existingSid || randomUUID();
  const payload: AuthPayload = {
    userId: userIdStr,
    email: user.email.toLowerCase().trim(),
    userType: normalizeUserType(user.userType),
    sid,
  };

  const accessToken = signAccessToken(payload);
  const refreshToken = signRefreshToken(payload);

  const db = await getDb();
  if (db && user._id) {
    const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000); // 30 days
    const tokenDoc: IRefreshToken = {
      userId: new ObjectId(user._id),
      token: refreshToken,
      sid,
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
  if (payload.sid && (await isSessionRevoked(payload.sid))) {
    return null;
  }

  const db = await getDb();
  if (!db) {
    return null;
  }

  const tokensColl = db.collection<IRefreshToken>('refresh_tokens');
  // Atomically claim the token so it can only be used once.
  const existingToken = await tokensColl.findOneAndUpdate(
    { token: oldRefreshToken, revoked: false, sessionRevoked: { $ne: true } },
    { $set: { revoked: true, revokedAt: new Date() } }
  );

  if (!existingToken || existingToken.expiresAt < new Date()) {
    return null;
  }

  // Fetch the user
  const usersColl = db.collection<IUser>('users');
  const user = await usersColl.findOne({ _id: new ObjectId(payload.userId), isActive: true });
  if (!user) {
    return null;
  }

  // Generate new tokens, keeping the same session id so logout revokes the whole chain.
  const newTokens = await createSessionTokens(user, userAgent, ipAddress, existingToken.sid || payload.sid);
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

/** Looks up the session id recorded for a refresh token (for logout). */
export async function getSidForRefreshToken(token: string): Promise<string | null> {
  if (!token) return null;
  const decoded = verifyRefreshToken(token);
  if (decoded?.sid) return decoded.sid;
  const db = await getDb();
  if (!db) return null;
  const doc = await db
    .collection<IRefreshToken>('refresh_tokens')
    .findOne({ token }, { projection: { sid: 1 } });
  return doc?.sid || null;
}

export function parseCookies(cookieHeader: string | null): Record<string, string> {
  const list: Record<string, string> = {};
  if (!cookieHeader) return list;
  cookieHeader.split(';').forEach((cookie) => {
    let [name, ...rest] = cookie.split('=');
    name = name?.trim();
    if (!name) return;
    const value = rest.join('=').trim();
    try {
      list[name] = decodeURIComponent(value);
    } catch {
      list[name] = value;
    }
  });
  return list;
}

/** Returns the raw access token from the Authorization header or host-appropriate cookies, if any. */
export function getAccessTokenFromRequest(request: Request): string | null {
  const authHeader = request.headers.get('authorization');
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.substring(7).trim();
    if (token) return token;
  }
  const cookies = parseCookies(request.headers.get('cookie'));
  if (isAdminHost(request)) {
    return cookies['admin_access_token'] || cookies['access_token'] || cookies['accessToken'] || null;
  }
  return cookies['access_token'] || cookies['accessToken'] || null;
}

export function getRefreshTokenFromRequest(request: Request): string | null {
  const cookies = parseCookies(request.headers.get('cookie'));
  if (isAdminHost(request)) {
    return cookies['admin_refresh_token'] || cookies['refresh_token'] || cookies['refreshToken'] || null;
  }
  return cookies['refresh_token'] || cookies['refreshToken'] || null;
}

async function acceptIfActive(payload: AuthPayload | null): Promise<AuthPayload | null> {
  if (!payload) return null;
  if (payload.sid && (await isSessionRevoked(payload.sid))) return null;
  return payload;
}

export async function getAuthUser(request: Request): Promise<AuthPayload | null> {
  // 1. Check Authorization header
  const authHeader = request.headers.get('authorization');
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.substring(7).trim();
    const payload = await acceptIfActive(verifyAccessToken(token));
    if (payload) return payload;
  }

  // 2. Check host-appropriate cookies
  const cookies = parseCookies(request.headers.get('cookie'));
  const adminHost = isAdminHost(request);
  const tokenFromCookie = adminHost
    ? cookies['admin_access_token'] || cookies['access_token'] || cookies['accessToken']
    : cookies['access_token'] || cookies['accessToken'];
  if (tokenFromCookie) {
    const payload = await acceptIfActive(verifyAccessToken(tokenFromCookie));
    if (payload) return payload;
  }

  return null;
}

export function unauthorizedResponse(): NextResponse {
  return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
}

export async function requireAuth(request: Request): Promise<{
  user: AuthPayload | null;
  errorResponse: NextResponse | null;
}> {
  const user = await getAuthUser(request);
  if (!user) {
    return { user: null, errorResponse: unauthorizedResponse() };
  }
  return { user, errorResponse: null };
}

export async function requireAdmin(
  request: Request,
  requiredPermission?: string
): Promise<{
  user: IUser | null;
  auth: AuthPayload | null;
  errorResponse: NextResponse | null;
}> {
  const allowFallback = process.env.ADMIN_ALLOW_PATH_FALLBACK === 'true';
  if (!isAdminHost(request) && !allowFallback) {
    return {
      user: null,
      auth: null,
      errorResponse: NextResponse.json({ error: 'Not found' }, { status: 404 }),
    };
  }

  const { user: authUser, errorResponse } = await requireAuth(request);
  if (errorResponse || !authUser) {
    return { user: null, auth: null, errorResponse: errorResponse ?? unauthorizedResponse() };
  }

  const db = await getDb();
  if (!db) {
    return {
      user: null,
      auth: null,
      errorResponse: NextResponse.json({ error: 'Database service unavailable.' }, { status: 503 }),
    };
  }

  if (!ObjectId.isValid(authUser.userId)) {
    return {
      user: null,
      auth: null,
      errorResponse: NextResponse.json({ error: 'Forbidden' }, { status: 403 }),
    };
  }

  const dbUser = await db.collection<IUser>('users').findOne({
    _id: new ObjectId(authUser.userId),
    isActive: true,
  });

  if (!dbUser || (dbUser.userType !== 'admin' && dbUser.userType !== 'superadmin')) {
    return {
      user: null,
      auth: null,
      errorResponse: NextResponse.json({ error: 'Admin privileges required.' }, { status: 403 }),
    };
  }

  if (
    requiredPermission &&
    dbUser.userType !== 'superadmin' &&
    !(dbUser.adminPermissions || []).includes(requiredPermission)
  ) {
    return {
      user: null,
      auth: null,
      errorResponse: NextResponse.json({ error: `Missing permission: ${requiredPermission}` }, { status: 403 }),
    };
  }

  return { user: dbUser, auth: authUser, errorResponse: null };
}

export function setAuthCookies(
  response: NextResponse,
  tokens: IAuthTokens,
  options: { adminHost?: boolean } = {}
): void {
  const names = getAuthCookieNames(Boolean(options.adminHost));
  response.cookies.set(names.access, tokens.accessToken, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    maxAge: 3600,
    path: '/'
  });

  response.cookies.set(names.refresh, tokens.refreshToken, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    maxAge: 30 * 24 * 60 * 60,
    path: '/'
  });
}

export function clearAuthCookies(
  response: NextResponse,
  options: { adminHost?: boolean } = {}
): void {
  const targets = options.adminHost
    ? [getAuthCookieNames(true)]
    : [getAuthCookieNames(false), getAuthCookieNames(true)];
  for (const names of targets) {
    response.cookies.set(names.access, '', {
      httpOnly: true,
      sameSite: 'lax',
      maxAge: 0,
      path: '/'
    });
    response.cookies.set(names.refresh, '', {
      httpOnly: true,
      sameSite: 'lax',
      maxAge: 0,
      path: '/'
    });
  }
}
