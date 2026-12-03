/** Extracts a human-readable error message from RTK Query / fetch error objects. */
export function getApiErrorMessage(err: unknown, fallback: string): string {
  if (err && typeof err === "object" && "data" in err) {
    const apiErr = (err as { data?: { error?: string } }).data?.error;
    if (apiErr) return apiErr;
  }
  if (err instanceof Error && err.message) {
    return err.message;
  }
  return fallback;
}
