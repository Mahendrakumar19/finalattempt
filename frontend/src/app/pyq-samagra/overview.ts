// Reads PYQ Samagra's public numbers on the server, so every exam and year page has its content in the HTML.
import type { Overview } from '@/components/practice/samagra/shared';

const API = process.env.NEXT_PUBLIC_BACKEND_URL || 'http://localhost:5000';
export const SITE = 'https://finalattemptias.com';

/** null when the backend cannot be reached: the page then loads the numbers in the browser. */
export async function samagraOverview(exam: string | null): Promise<Overview | null> {
  try {
    const res = await fetch(`${API}/api/practice/samagra/overview${exam ? `?exam=${encodeURIComponent(exam)}` : ''}`, {
      next: { revalidate: 600 },
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return null;
    const body = await res.json();
    return body?.success ? (body.data as Overview) : null;
  } catch {
    return null;
  }
}

/** The exam named by a page address (upsc → UPSC), when PYQ Samagra has questions of it. */
export function examFromSlug(data: Overview | null, slug: string): { code: string; en: string; hi: string; count: number } | null {
  const code = decodeURIComponent(slug).toUpperCase();
  return data?.exams.find(e => e.code === code && e.count > 0) || null;
}
