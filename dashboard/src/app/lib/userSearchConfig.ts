import { NextResponse } from 'next/server';
import { ObjectId } from 'mongodb';
import { requireAuth } from './auth';

/**
 * Resolves the user_search_configs query for the logged-in user.
 *
 * Returns a 401 when there is no valid session. The dashboard's API client
 * refreshes the token on 401 and retries, so requests never silently fall
 * back to (and overwrite) another user's search configuration.
 */
export async function requireUserConfigQuery(
  request: Request
): Promise<{ query: { userId: ObjectId }; errorResponse: null } | { query: null; errorResponse: NextResponse }> {
  const { user, errorResponse } = await requireAuth(request);
  if (errorResponse || !user) {
    return { query: null, errorResponse: errorResponse! };
  }
  try {
    return { query: { userId: new ObjectId(user.userId) }, errorResponse: null };
  } catch {
    return {
      query: null,
      errorResponse: NextResponse.json({ error: 'Unauthorized', message: 'Invalid session.' }, { status: 401 }),
    };
  }
}
