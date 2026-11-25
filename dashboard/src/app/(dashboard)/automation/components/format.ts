export function formatDateTime(value: string | null | undefined): string {
  if (!value) return "—";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
}

export function formatRelative(value: string | null | undefined): string {
  if (!value) return "never";
  const d = new Date(value);
  const diff = d.getTime() - Date.now();
  if (Number.isNaN(diff)) return "—";
  const abs = Math.abs(diff);
  const mins = Math.round(abs / 60000);
  let text: string;
  if (mins < 1) text = "less than a minute";
  else if (mins < 60) text = `${mins} min`;
  else if (mins < 60 * 24) text = `${Math.round(mins / 60)} h`;
  else text = `${Math.round(mins / (60 * 24))} d`;
  if (mins < 1) return diff >= 0 ? "now" : "just now";
  return diff >= 0 ? `in ${text}` : `${text} ago`;
}

export function getErrorMessage(err: unknown, fallback: string): string {
  const e = err as { data?: { error?: string; message?: string }; error?: string } | undefined;
  return e?.data?.error || e?.data?.message || e?.error || fallback;
}
