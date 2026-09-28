/**
 * Helpers for never sending stored secrets (SMTP passwords, OAuth client secrets/tokens,
 * bot tokens, API keys) back to the browser, while still letting the UI save forms that
 * round-trip the masked value.
 */

export const SECRET_MASK = '••••••••';

const SECRET_KEY_RE = /(password|passwd|secret|token|api[_-]?key|private[_-]?key|cookie)/i;

export function isSecretKey(key: string): boolean {
  return SECRET_KEY_RE.test(key) && !/^has[A-Z]/.test(key);
}

function hasFlagName(key: string): string {
  return `has${key.charAt(0).toUpperCase()}${key.slice(1)}`;
}

/** True when a client-submitted secret means "unchanged" (mask echoed back, or left blank). */
export function isUnchangedSecret(value: unknown): boolean {
  return value === undefined || value === null || value === '' || value === SECRET_MASK;
}

/**
 * Deep-copies `value`, replacing every non-empty string under a secret-looking key with
 * SECRET_MASK and adding a sibling boolean `has<Key>` (e.g. password -> hasPassword).
 */
export function maskSecrets<T>(value: T): T {
  if (Array.isArray(value)) return value.map((v) => maskSecrets(v)) as unknown as T;
  if (!value || typeof value !== 'object' || value instanceof Date) return value;
  if (typeof (value as { toHexString?: unknown }).toHexString === 'function') return value; // ObjectId
  const out: Record<string, unknown> = {};
  for (const [key, v] of Object.entries(value as Record<string, unknown>)) {
    if (isSecretKey(key) && (typeof v === 'string' || v === null || v === undefined)) {
      const present = typeof v === 'string' && v.length > 0;
      out[key] = present ? SECRET_MASK : '';
      out[hasFlagName(key)] = present;
    } else {
      out[key] = maskSecrets(v);
    }
  }
  return out as T;
}

/**
 * Merges a client-submitted object with the stored one: for secret keys whose incoming value
 * is the mask or empty, the stored value is kept. The `has<Key>` flags produced by
 * maskSecrets are stripped so they are not persisted.
 */
export function mergeSecrets<T>(incoming: T, stored: unknown): T {
  if (Array.isArray(incoming)) {
    return incoming.map((v, i) => mergeSecrets(v, Array.isArray(stored) ? stored[i] : undefined)) as unknown as T;
  }
  if (!incoming || typeof incoming !== 'object' || incoming instanceof Date) return incoming;
  const storedObj = (stored && typeof stored === 'object' ? stored : {}) as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  const incomingObj = incoming as Record<string, unknown>;
  for (const [key, v] of Object.entries(incomingObj)) {
    // Drop hasX flags that only exist because of maskSecrets.
    if (/^has[A-Z]/.test(key)) {
      const base = key.charAt(3).toLowerCase() + key.slice(4);
      if (isSecretKey(base) && typeof v === 'boolean') continue;
    }
    if (isSecretKey(key) && (typeof v === 'string' || v === null || v === undefined)) {
      out[key] = isUnchangedSecret(v) && storedObj[key] !== undefined ? storedObj[key] : v === SECRET_MASK ? '' : v;
    } else {
      out[key] = mergeSecrets(v, storedObj[key]);
    }
  }
  // Keep stored secrets the client omitted entirely.
  for (const [key, v] of Object.entries(storedObj)) {
    if (!(key in out) && isSecretKey(key) && typeof v === 'string') out[key] = v;
  }
  return out as T;
}
