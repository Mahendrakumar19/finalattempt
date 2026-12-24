import { startQuiz } from '@/lib/api';
import { dict, isLang } from '@/lib/i18n';
import { parseScore } from '@/lib/score';
import { OG_SIZE, shareImage } from '@/components/ShareImage';

export const size = OG_SIZE;
export const contentType = 'image/png';
export const alt = 'Orbit360';

export default async function Image({ params }: { params: Promise<{ lang: string; slug: string; result: string }> }) {
  const { lang: raw, slug, result } = await params;
  const lang = isLang(raw) ? raw : 'en';
  const t = dict(lang);
  const score = parseScore(result);
  let title = t.quizTitle;
  try { if (/^[A-Za-z0-9_-]{1,160}$/.test(slug)) title = (await startQuiz(slug, lang)).quiz.title; } catch { /* keep the generic name */ }
  return shareImage({
    kicker: title,
    title: score ? t.scoreTitle(score.s, score.n) : t.quizTitle,
    footer: t.takeThisQuiz + ' · orbit360.in/quiz',
    lang,
  });
}
