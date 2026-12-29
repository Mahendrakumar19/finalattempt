/**
 * Which articles have a quiz with questions about them. A quiz belongs to a day, not to an article, so its
 * questions are compared with the articles of that day and the two before it (the automatic quiz is made just
 * after midnight from the previous day's news). An article gets a quiz only on a clear match. No database here.
 */
export type QuizForMatch = { slug: string; date: string; questions: string[] };
type ArticleForMatch = { id: string; title: string; summary: string; content: string; date: string };

const STOP = new Set(('the a an of in on for to and or is are was were with by from which what who following statements statement regarding consider given above correct only both neither nor '
  + 'how many has have had been that this its it as at under into recently recent india indian government be not than between their after during about most state new when where first year country '
  + 'national reference true news place places').split(' '));
const words = (s: string) => [...new Set(String(s || '').replace(/<[^>]+>/g, ' ').toLowerCase().split(/[^\p{L}\p{M}\p{N}]+/u)
  .filter(w => w.length > 1 && !STOP.has(w)).map(w => (/^[a-z]{5,}s$/.test(w) && !/ss$/.test(w) ? w.slice(0, -1) : w)))];

const DAYS_BACK = 2;
const dayBefore = (date: string, days: number) => new Date(Date.parse(`${date}T12:00:00Z`) - days * 86_400_000).toISOString().slice(0, 10);

/** The slug of the best quiz for each article that has one. */
export function quizByArticle(quizzes: QuizForMatch[], articles: ArticleForMatch[]): Map<string, string> {
  const best = new Map<string, { slug: string; questions: number; score: number }>();
  const read = new Map<string, { title: Set<string>; all: Set<string> }>();
  for (const quiz of quizzes) {
    if (!quiz.questions.length || !/^\d{4}-\d{2}-\d{2}$/.test(quiz.date)) continue;
    const from = dayBefore(quiz.date, DAYS_BACK);
    const near = articles.filter(a => a.date >= from && a.date <= quiz.date).map(a => {
      if (!read.has(a.id)) read.set(a.id, { title: new Set(words(a.title)), all: new Set(words(`${a.title} ${a.summary} ${a.content}`)) });
      return { id: a.id, ...read.get(a.id)! };
    });
    if (!near.length) continue;
    // Words found in few articles say most about the topic
    const seenIn = new Map<string, number>();
    for (const a of near) for (const w of a.all) seenIn.set(w, (seenIn.get(w) || 0) + 1);
    const sum = (ws: string[]) => ws.reduce((n, w) => n + Math.max(0, Math.log((near.length + 1) / ((seenIn.get(w) || 0) + 0.5))), 0);

    const found = new Map<string, { questions: number; score: number }>();
    for (const question of quiz.questions) {
      const asked = words(question);
      const total = sum(asked);
      if (!total) continue;
      const scored = near.map(a => {
        const inTitle = asked.filter(w => a.title.has(w));
        const covered = sum(asked.filter(w => a.all.has(w))) / total, title = sum(inTitle);
        return { id: a.id, score: covered + title / 12, clear: covered >= 0.6 && inTitle.length >= 2 && title >= 3 };
      });
      const top = Math.max(...scored.map(s => s.score));
      // Two articles about the same news can both match one question
      for (const s of scored) if (s.clear && s.score >= top - 0.25) {
        const f = found.get(s.id) || { questions: 0, score: 0 };
        found.set(s.id, { questions: f.questions + 1, score: Math.max(f.score, s.score) });
      }
    }
    for (const [id, f] of found) {
      const b = best.get(id);
      if (!b || f.questions > b.questions || (f.questions === b.questions && f.score > b.score)) best.set(id, { slug: quiz.slug, ...f });
    }
  }
  return new Map([...best].map(([id, b]) => [id, b.slug]));
}
