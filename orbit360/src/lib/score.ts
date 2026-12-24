/** "8-10" or "6.67-10" from a shared score link. Null for anything else. */
export function parseScore(raw: string): { s: string; n: string } | null {
  const m = /^(\d{1,3}(?:\.\d{1,2})?)-(\d{1,3})$/.exec(raw);
  if (!m) return null;
  const s = Number(m[1]), n = Number(m[2]);
  if (n < 1 || s > n) return null;
  return { s: String(s), n: String(n) };
}
