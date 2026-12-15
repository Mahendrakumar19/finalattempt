import fs from 'fs';
import path from 'path';
import { db, DynamicCurrentAffairEdition, DynamicCurrentAffairArticle } from '../db';
import { ArticleCoverService, coverImageHtml } from './articleCoverService';
import { VISUAL_PROMPT_JSON, VISUAL_PROMPT_RULES, renderVisualHtml, visualSectionIndex, yearsAreInNote } from './articleVisuals';
import { readEnvList } from './envConfig';

interface RawNewsItem {
  source: string;
  /** PIB | All India Radio | The Hindu | Indian Express */
  sourceGroup: string;
  /** Feed-level hint passed to the editor prompt, e.g. "Bihar" or "international" */
  hint?: string;
  title: string;
  description: string;
  link: string;
  pubDate?: number;
}

export class AutoNewsAgent {
  private apiKeys: string[] = [];

  constructor() {
    this.apiKeys = this.getApiKeys();
  }

  public getApiKeys(): string[] {
    const keys: string[] = [];
    const envVars = [process.env.GEMINI_API_KEYS, process.env.GEMINI_API_KEY];
    for (const ev of envVars) {
      if (ev) {
        keys.push(...ev.split(',').map(k => k.trim()).filter(Boolean));
      }
    }

    // Direct file inspection fallback (ensures VPS works even without pm2 --update-env)
    const candidatePaths = [
      path.resolve(process.cwd(), '.env'),
      path.resolve(process.cwd(), 'backend/.env'),
      path.resolve(__dirname, '.env'),
      path.resolve(__dirname, '../.env'),
      path.resolve(__dirname, '../../.env'),
      '/var/www/finalattempt/backend/.env',
      '/var/www/finalattempt/.env'
    ];

    for (const p of candidatePaths) {
      try {
        if (fs.existsSync(p)) {
          const content = fs.readFileSync(p, 'utf8');
          const matchKeys = content.match(/GEMINI_API_KEYS\s*=\s*([^\r\n#]+)/);
          if (matchKeys && matchKeys[1]) {
            const raw = matchKeys[1].trim().replace(/^['"]|['"]$/g, '');
            keys.push(...raw.split(',').map(k => k.trim()).filter(Boolean));
          }
          const matchSingle = content.match(/GEMINI_API_KEY\s*=\s*([^\r\n#]+)/);
          if (matchSingle && matchSingle[1]) {
            const raw = matchSingle[1].trim().replace(/^['"]|['"]$/g, '');
            if (raw) keys.push(raw);
          }
        }
      } catch {}
    }

    const unique = Array.from(new Set(keys.map(k => k.trim()))).filter(k => k.length > 5);
    this.apiKeys = unique;
    return unique;
  }

  /**
   * Call Gemini with key rotation and model fallback. Returns the raw text of the first successful candidate.
   */
  public async generateGeminiText(prompt: string, maxOutputTokens: number = 3500, timeoutMs: number = 20000): Promise<string> {
    const apiKeys = this.getApiKeys();
    if (apiKeys.length === 0) {
      const viaGroq = await groqText(prompt, maxOutputTokens, timeoutMs).catch(() => '');
      if (viaGroq) return viaGroq;
      throw new Error('No GEMINI_API_KEY / GEMINI_API_KEYS (or GROQ_API_KEY) found. Please configure them in backend/.env');
    }

    console.log(`[AutoNewsAgent] Active key pool size: ${apiKeys.length} Gemini API keys.`);

    // Free-tier quotas are per model, so several models give more requests per day/minute
    const modelsToTry = [
      { ver: 'v1beta', name: 'gemini-3.5-flash-lite' },
      { ver: 'v1beta', name: 'gemini-3.1-flash-lite' },
      { ver: 'v1beta', name: 'gemini-3.8-flash' },
      { ver: 'v1beta', name: 'gemini-3.5-flash' },
      { ver: 'v1beta', name: 'gemini-3.7-flash' },
      { ver: 'v1beta', name: 'gemini-3.1-pro-preview' }
    ];
    let geminiResponseText = '';
    const errorsList: string[] = [];

    keyLoop: for (let keyIdx = 0; keyIdx < apiKeys.length; keyIdx++) {
      const apiKey = apiKeys[keyIdx];
      const keyMask = apiKey.length > 8 ? `${apiKey.slice(0, 4)}...${apiKey.slice(-4)}` : '***';

      for (const m of modelsToTry) {
        try {
          const url = `https://generativelanguage.googleapis.com/${m.ver}/models/${m.name}:generateContent?key=${apiKey}`;
          const ctrl = new AbortController();
          const timeoutId = setTimeout(() => ctrl.abort(), timeoutMs);

          const resp = await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              contents: [{ parts: [{ text: prompt }] }],
              generationConfig: {
                temperature: 0.2,
                maxOutputTokens,
                responseMimeType: 'application/json'
              }
            }),
            signal: ctrl.signal
          });
          clearTimeout(timeoutId);

          if (resp.ok) {
            const data: any = await resp.json();
            const candidate = data.candidates?.[0]?.content?.parts?.find((p: any) => p.text)?.text || data.candidates?.[0]?.content?.parts?.[0]?.text;
            if (candidate) {
              console.log(`[AutoNewsAgent] Successfully generated content using Key #${keyIdx + 1} (${keyMask}) with ${m.ver}/${m.name} (${candidate.length} chars)`);
              geminiResponseText = candidate;
              break keyLoop;
            } else {
              errorsList.push(`Key #${keyIdx + 1} ${m.name}: empty candidate`);
            }
          } else {
            const errText = await resp.text().catch(() => '');
            let msg = errText.slice(0, 180).replace(/\r?\n/g, ' ');
            try {
              const parsedErr = JSON.parse(errText);
              if (parsedErr.error?.message) {
                msg = parsedErr.error.message;
              }
            } catch {}

            console.warn(`[AutoNewsAgent] Key #${keyIdx + 1} (${keyMask}) with ${m.ver}/${m.name} returned HTTP ${resp.status}:`, msg);

            if (resp.status === 429) {
              errorsList.push(`Key #${keyIdx + 1} (${keyMask}) Quota Exceeded (429)`);
              // Quota is per model: try this key's next model before moving to the next key
            } else {
              errorsList.push(`Key #${keyIdx + 1} ${m.ver}/${m.name} HTTP ${resp.status}: ${msg}`);
            }
          }
        } catch (err: any) {
          errorsList.push(`Key #${keyIdx + 1} ${m.ver}/${m.name} err: ${err.message}`);
          console.warn(`[AutoNewsAgent] Key #${keyIdx + 1} request failed:`, err.message);
        }
      }
    }

    if (!geminiResponseText) {
      // Gemini quota used up or overloaded: fall back to Groq when a key is configured
      try {
        const viaGroq = await groqText(prompt, maxOutputTokens, timeoutMs);
        if (viaGroq) return viaGroq;
      } catch (err: any) {
        errorsList.push(`Groq: ${err.message}`);
      }
      throw new Error(`All ${apiKeys.length} Gemini API keys failed or exhausted. Reason: ${errorsList.join(' | ')}`);
    }
    return geminiResponseText;
  }

  /** Strip code fences and surrounding prose, then JSON.parse the outermost object. */
  public parseJsonObject(text: string): any {
    let cleaned = text.trim();
    if (cleaned.startsWith('```')) {
      cleaned = cleaned.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '').trim();
    }
    const firstBrace = cleaned.indexOf('{');
    const lastBrace = cleaned.lastIndexOf('}');
    if (firstBrace !== -1 && lastBrace !== -1) {
      cleaned = cleaned.substring(firstBrace, lastBrace + 1);
    }
    return JSON.parse(cleaned);
  }

  /**
   * Fetch recent items from PIB, All India Radio (News On AIR), The Hindu and Indian Express.
   * Items older than `maxAgeHours` (when the feed gives a date) are dropped, titles are de-duplicated.
   */
  /**
   * Headlines from PIB, AIR, The Hindu and Indian Express published on a past date (IST),
   * via Google News search with a date window. Only headlines are available for these.
   */
  public async fetchFeedsForDate(date: string): Promise<RawNewsItem[]> {
    const day = new Date(`${date}T00:00:00+05:30`).getTime();
    const ymd = (t: number) => new Date(t).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
    const after = ymd(day - 24 * 3600 * 1000);
    const before = ymd(day + 24 * 3600 * 1000);
    const sites: { site: string; group: SourceGroup }[] = [
      { site: 'pib.gov.in', group: 'PIB' },
      { site: 'newsonair.gov.in', group: 'All India Radio' },
      { site: 'thehindu.com', group: 'The Hindu' },
      { site: 'indianexpress.com', group: 'Indian Express' },
    ];
    const items: RawNewsItem[] = [];
    await Promise.allSettled(sites.map(async ({ site, group }) => {
      const url = `https://news.google.com/rss/search?q=${encodeURIComponent(`site:${site} after:${after} before:${before}`)}&hl=en-IN&gl=IN&ceid=IN:en`;
      const xml = await fetchText(url, 12000).catch(() => '');
      const found = Array.from(xml.matchAll(/<item>[\s\S]*?<\/item>/gi)).map(m => m[0]);
      let count = 0;
      for (const it of found) {
        if (count >= 35) break;
        const pub = Date.parse(cleanText(readTag(it, 'pubDate')));
        if (Number.isNaN(pub) || ymd(pub) !== date) continue;
        const title = cleanText(readTag(it, 'title')).replace(/\s+-\s+[^-]+$/, '').trim();
        if (title.length < 12 || /live|live updates|photos|video|quiz|horoscope/i.test(title)) continue;
        items.push({ source: group, sourceGroup: group, title, description: '', link: cleanText(readTag(it, 'link')), pubDate: pub });
        count++;
      }
    }));
    console.log(`[AutoNewsAgent] Archive search for ${date}: ${items.length} headlines.`);
    const seen = new Set<string>();
    return items.filter(i => {
      const k = normaliseTitle(i.title).slice(0, 60);
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
  }

  public async fetchRawFeeds(maxAgeHours: number = 36): Promise<RawNewsItem[]> {
    const rawItems: RawNewsItem[] = [];
    const cutoff = Date.now() - maxAgeHours * 3600 * 1000;

    const results = await Promise.allSettled(NEWS_FEEDS.map(async (feed) => {
      let xml = '';
      for (let attempt = 0; attempt < 2 && !xml.includes('<item'); attempt++) {
        xml = await fetchText(feed.url, 10000).catch(() => '');
      }
      if (!xml.includes('<item')) return { feed, count: 0 };

      let count = 0;
      const itemRegex = /<item[\s\S]*?<\/item>/gi;
      let match: RegExpExecArray | null;
      while ((match = itemRegex.exec(xml)) !== null && count < feed.limit) {
        const itemStr = match[0];
        const title = cleanText(readTag(itemStr, 'title'));
        if (title.length < 12) continue;
        if (/\blive\b|live updates|highlights:|photos|video:|quiz|horoscope|ipl|cricket score/i.test(title)) continue;

        const pub = Date.parse(cleanText(readTag(itemStr, 'pubDate')));
        if (!Number.isNaN(pub) && pub < cutoff) continue;

        rawItems.push({
          source: feed.source,
          sourceGroup: feed.group,
          hint: feed.hint,
          title,
          description: cleanText(readTag(itemStr, 'description')).slice(0, 320),
          link: cleanText(readTag(itemStr, 'link')),
          pubDate: Number.isNaN(pub) ? undefined : pub,
        });
        count++;
      }
      return { feed, count };
    }));

    const summary = results.map(r => r.status === 'fulfilled' ? `${r.value.feed.source}:${r.value.count}` : 'failed').join(', ');
    console.log(`[AutoNewsAgent] Feed items → ${summary}`);

    // De-duplicate near-identical headlines across sources
    const seen = new Set<string>();
    return rawItems.filter(item => {
      const key = normaliseTitle(item.title).slice(0, 60);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }

  /**
   * Build a DRAFT daily edition from today's feeds:
   *  1. pick the most exam-relevant stories (one Gemini call),
   *  2. write each story bilingually in our house structure (one call per story, in parallel),
   *  3. render the HTML ourselves so every article looks like the manually written ones,
   *  4. add the new articles to that date's edition without touching articles already there.
   */
  public async generateDailyEdition(targetDate?: string, asDraft: boolean = true): Promise<DynamicCurrentAffairEdition> {
    const pubDate = targetDate || new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });

    if (!/^\d{4}-\d{2}-\d{2}$/.test(pubDate)) throw new Error('Date must be in YYYY-MM-DD format.');
    const todayIst = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
    if (pubDate > todayIst) throw new Error('Cannot auto-draft news for a future date.');
    // Live RSS feeds only hold the last day or two; older dates come from a date-bounded news search
    const isPastDate = pubDate < new Date(Date.now() - 24 * 3600 * 1000).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
    const rawFeeds = isPastDate ? await this.fetchFeedsForDate(pubDate) : await this.fetchRawFeeds();
    if (rawFeeds.length === 0) {
      throw new Error('Could not read any news feed (PIB, AIR, The Hindu, Indian Express). Check the server internet connection and try again.');
    }

    // Avoid repeating topics already covered in the last few editions (and today's own edition)
    const allEditions = await db.getDynamicCurrentAffairsEditions(true).catch(() => [] as DynamicCurrentAffairEdition[]);
    const existingEdition = allEditions.find(e => e.publishDate === pubDate) || null;
    const recentTitles = allEditions
      .filter(e => e.publishDate <= pubDate)
      .sort((a, b) => b.publishDate.localeCompare(a.publishDate))
      .slice(0, 5)
      .flatMap(e => (e.articles || []).map(a => a.title))
      .filter(Boolean)
      .slice(0, 60);

    // ── Stage 1: selection ──
    const digest = rawFeeds.slice(0, 140).map((f, i) =>
      `${i + 1}. [${f.source}${f.hint ? ` | ${f.hint}` : ''}] ${f.title}${f.description ? ` — ${f.description.slice(0, 180)}` : ''}`
    ).join('\n');

    const selectionPrompt = `You are the chief current-affairs editor of "Final Attempt", a coaching institute for UPSC CSE, BPSC, UPPSC and other State PCS exams.
Below are the headlines for ${pubDate} from PIB, All India Radio, The Hindu and Indian Express.

Pick the ${STORIES_PER_EDITION} stories that are MOST useful for these exams (Prelims facts or Mains GS-1/2/3/4 analysis):
- Prefer: government schemes and policies, PIB releases, constitutional/legal developments, Supreme Court rulings, economy and RBI, international relations and summits, environment and biodiversity, science and technology, defence, reports and indices, Bihar / Uttar Pradesh / Arunachal state developments.
- Reject: crime, accidents, weather alerts, party politics and blame games, elections gossip, celebrities, sports results, live blogs, opinion with no factual peg.
- Include at least one INTERNATIONAL story if any is relevant. Include a BIHAR or UP story only if it is genuinely exam-relevant.
- Do NOT pick a topic already covered recently: ${recentTitles.length ? recentTitles.map(t => `"${t}"`).join('; ') : 'none'}.
- If two headlines are the same story, combine them in one entry (list both numbers).

Return ONLY JSON:
{
  "summary": "2-line English overview of the selected stories",
  "summary_hi": "उसी का 2 पंक्तियों का हिंदी सारांश",
  "stories": [
    { "items": [3, 41], "category": "NATIONAL", "importance": "HIGH", "angle": "one line: the exam angle to cover" }
  ]
}
category is exactly one of: NATIONAL, INTERNATIONAL, BIHAR, UP, ARUNACHAL. importance is HIGH, MEDIUM or LOW.

Headlines:
${digest}`;

    const selection = this.parseJsonObject(await this.generateGeminiText(selectionPrompt, 2500, 45000));
    const stories: { items: number[]; category: string; importance: string; angle: string }[] =
      (Array.isArray(selection?.stories) ? selection.stories : [])
        .map((s: any) => ({
          items: (Array.isArray(s.items) ? s.items : [s.items]).map((n: any) => Number(n)).filter((n: number) => n >= 1 && n <= rawFeeds.length),
          category: String(s.category || 'NATIONAL'),
          importance: String(s.importance || 'MEDIUM'),
          angle: String(s.angle || ''),
        }))
        .filter((s: { items: number[] }) => s.items.length > 0)
        .slice(0, STORIES_PER_EDITION);

    if (stories.length === 0) {
      throw new Error('Gemini did not select any exam-relevant story from today\'s feeds. Try again in a while.');
    }

    // ── Stage 2: write each story (parallel, best effort) ──
    // Two at a time (free-tier keys allow only a few requests per minute), one retry per story
    const written = await mapSettledLimit(stories, 2, async (story, idx) => {
      const items = story.items.map(n => rawFeeds[n - 1]);
      const sourceTexts = await Promise.all(items.slice(0, 2).map(it => /news\.google\.com/.test(it.link) ? Promise.resolve('') : fetchArticleText(it.link)));
      const material = items.map((it, i) =>
        `SOURCE ${i + 1}: ${it.source}\nHeadline: ${it.title}\nBlurb: ${it.description}\nLink: ${it.link}\nText: ${(sourceTexts[i] || '(not available)').slice(0, 5000)}`
      ).join('\n\n');

      const writerPrompt = `Write one current-affairs note for UPSC / BPSC / UPPSC aspirants in the Final Attempt house style, in BOTH English and Hindi.
Use ONLY facts from the source material below; do not invent numbers, dates or names. Exam angle: ${story.angle || 'general studies'}.

Rules:
- LENGTH: the English note ("en": all bullet points together) must be ${ARTICLE_MIN_WORDS}–${ARTICLE_MAX_WORDS} words. This is a full study note, not a brief. The Hindi note must cover the same content at similar length.
- Write like a good teacher explaining the topic to an aspirant who is reading about it for the first time: what happened, why it happened, how it works, and what it means for India. The reader must understand the issue, not just memorise facts.
- Explain every technical term the first time it appears (e.g. what "cabotage" or "repo rate" means) in simple words.
- Connect the news to the static syllabus inside the explanation (constitutional provision, law, earlier scheme, related policy such as Act East, the geography involved) instead of listing trivia.
- Do NOT write trivia lines such as the minister's name, the date of a cabinet meeting or a bare list of numbers. Use a number only when it helps understanding, and say what it means.
- Bullet points only, each 1–2 clear sentences (15–30 words). Aim for about 25 bullet points in total. You may wrap a key term in **double asterisks** for bold.
- If the source text is thin, add well-known static background (the scheme/institution/law, its history, constitutional or legal basis, related ministries, earlier editions) — but never invent numbers, dates or names about the news itself.
- "en" and "hi" must have the same structure. The Hindi must be natural, fully in Hindi (Devanagari), using standard exam terminology (keep scheme/act names and abbreviations as commonly written).
- whyInNews: 2–3 points.
- sections: 4–5 sections in a logical teaching order with headings that fit this topic, for example "Background", "What is the Agreement?", "Key Features", "Why it Matters for India", "Challenges", "Way Forward". 4–5 points each.
- conclusion: 1–2 points that sum up the significance.
- Headings describe the subject itself. Never use headings about exams (e.g. "Significance for UPSC", "Exam Relevance", "Prelims Facts", "Mains Perspective").
${VISUAL_PROMPT_RULES}

Return ONLY JSON:
{
  "title": "Short exam-style headline in English (no clickbait, max 10 words)",
  "title_hi": "हिंदी शीर्षक",
  "summary": "2-sentence English summary",
  "summary_hi": "2 वाक्यों का हिंदी सारांश",
  "tags": ["GS2", "Polity", "Prelims"],
  "imageSearch": "2-4 plain English words to find a real photo of the subject (e.g. 'container port India', 'Supreme Court of India', 'Ganges river')",
  "imagePrompt": "one sentence describing a realistic background photo for this news, with no text in it",
${VISUAL_PROMPT_JSON}
  "en": { "whyInNews": ["..."], "sections": [{ "heading": "...", "points": ["..."] }], "conclusion": ["..."] },
  "hi": { "whyInNews": ["..."], "sections": [{ "heading": "...", "points": ["..."] }], "conclusion": ["..."] }
}

Source material:
${material}`;

      let note = this.parseJsonObject(await this.generateGeminiText(writerPrompt, 12000, 90000));
      // One retry when the model writes a short brief instead of a full note
      const firstWords = noteWordCount(asNoteBlock(note?.en));
      if (firstWords < ARTICLE_MIN_WORDS - 50) {
        console.log(`[AutoNewsAgent] Story ${idx + 1} came out at ${firstWords} words, asking for a longer version.`);
        const longer = await this.generateGeminiText(
          `${writerPrompt}

IMPORTANT: your previous attempt was only ${firstWords} words. Write the FULL ${ARTICLE_MIN_WORDS}–${ARTICLE_MAX_WORDS} word note this time, with every section complete.`,
          12000, 90000
        ).then(t => this.parseJsonObject(t)).catch(() => null);
        if (longer && noteWordCount(asNoteBlock(longer?.en)) > firstWords) note = longer;
      }
      return { story, items, note, idx };
    });

    const failures = written.filter(w => w.status === 'rejected').map(w => (w as PromiseRejectedResult).reason?.message || 'unknown error');
    if (failures.length) console.warn(`[AutoNewsAgent] ${failures.length} story write-up(s) failed:`, failures.join(' | '));

    const editionId = existingEdition?.id || ''; // the server gives a new day its own id
    const usedSlugs = new Set((existingEdition?.articles || []).map(a => a.slug));
    const existingTitleKeys = new Set((existingEdition?.articles || []).map(a => normaliseTitle(a.title)));

    const newArticles: DynamicCurrentAffairArticle[] = [];
    for (const w of written) {
      if (w.status !== 'fulfilled') continue;
      const { story, items, note, idx } = w.value;
      const en = asNoteBlock(note?.en);
      const hi = asNoteBlock(note?.hi);
      const title = cleanText(String(note?.title || items[0]?.title || '')).slice(0, 140);
      if (!title || !en.whyInNews.length) continue;
      if (existingTitleKeys.has(normaliseTitle(title))) continue;

      let slug = slugify(title) || `article-${Date.now()}-${idx}`;
      while (usedSlugs.has(slug)) slug = `${slug}-${Math.random().toString(36).slice(2, 5)}`;
      usedSlugs.add(slug);

      const sourceNames = Array.from(new Set(items.map(i => i.sourceGroup)));
      const sourceLinks = items.filter(i => i.link).map(i => ({ name: i.source, url: i.link }));
      const hasHindi = hi.whyInNews.length > 0;
      const titleHi = cleanText(String(note?.title_hi || '')) || title;
      const summary = cleanText(String(note?.summary || items[0]?.description || ''));
      const summaryHi = cleanText(String(note?.summary_hi || '')) || summary;
      const tags = Array.isArray(note?.tags) ? note.tags.map((t: any) => cleanText(String(t))).filter(Boolean).slice(0, 8) : [];
      const words = noteWordCount(en);

      newArticles.push({
        id: `auto-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
        editionId,
        slug,
        title,
        title_hi: titleHi,
        summary,
        summary_hi: summaryHi,
        content: renderNoteHtml(en, 'en', sourceLinks, note?.visual),
        content_hi: hasHindi ? renderNoteHtml(hi, 'hi', sourceLinks, note?.visual) : renderNoteHtml(en, 'en', sourceLinks, note?.visual),
        category: normaliseCategory(story.category, items),
        publishStatus: asDraft ? 'DRAFT' : 'PUBLISHED',
        publishedDate: pubDate,
        readingTime: `${Math.max(2, Math.round(words / 180))} min read`,
        importance: (['HIGH', 'MEDIUM', 'LOW'].includes(story.importance.toUpperCase()) ? story.importance.toUpperCase() : 'MEDIUM') as 'HIGH' | 'MEDIUM' | 'LOW',
        publish_target: 'both',
        language: 'bilingual',
        whyInNews: en.whyInNews.join('\n'),
        keyHighlights: en.sections.map(s => `${s.heading}: ${s.points.join(' ')}`).join('\n'),
        importantFacts: '',
        examRelevance: '',
        tags: Array.from(new Set([...tags, ...sourceNames])),
        subjects: [],
        exams: ['UPSC CSE', 'BPSC', 'UPPSC', 'State PCS'],
        media: [],
        sources: sourceNames,
      } as unknown as DynamicCurrentAffairArticle);
    }

    // 16:9 Final Attempt cover for each article (best effort: an article without a cover is still saved)
    const coverService = new ArticleCoverService(() => this.getApiKeys());
    const noteById = new Map<string, any>();
    for (const w of written) if (w.status === 'fulfilled') noteById.set(String(w.value.idx), w.value.note);
    await Promise.allSettled(newArticles.map(async (art) => {
      const idx = String(art.id).split('-')[2];
      const note = noteById.get(idx) || {};
      try {
        const cover = await coverService.createCover({
          title: art.title,
          title_hi: art.title_hi,
          category: art.category,
          date: pubDate,
          slug: art.slug,
          imageSearch: cleanText(String(note.imageSearch || '')),
          imagePrompt: cleanText(String(note.imagePrompt || '')),
        });
        art.content = coverImageHtml(cover.url, art.title, cover.credit) + (art.content || '');
        art.content_hi = coverImageHtml(cover.url_hi || cover.url, art.title_hi || art.title, cover.credit) + (art.content_hi || '');
        art.media = [{ type: 'COVER', url: cover.url }];
      } catch (err: any) {
        console.warn(`[AutoNewsAgent] Cover image failed for "${art.title}":`, err.message);
      }
    }));

    if (newArticles.length === 0) {
      throw new Error(failures.length
        ? `Could not write any article. Gemini errors: ${failures.slice(0, 2).join(' | ')}`
        : 'All selected stories were already in today\'s edition — nothing new to add.');
    }

    const edition: DynamicCurrentAffairEdition = {
      id: editionId,
      publishDate: pubDate,
      summary: existingEdition?.summary || cleanText(String(selection?.summary || '')) || `Daily Current Affairs for ${pubDate}`,
      title_hi: existingEdition?.title_hi || `दैनिक समसामयिकी - ${pubDate}`,
      summary_hi: existingEdition?.summary_hi || cleanText(String(selection?.summary_hi || '')) || `${pubDate} की प्रमुख समसामयिकी।`,
      publish_target: existingEdition?.publish_target || 'both',
      articles: newArticles,
    };

    // Upsert: only the new articles are sent, the rest of the day's edition stays as it is
    const ok = await db.createOrUpdateDynamicCurrentAffairEdition(edition);
    if (!ok) throw new Error('Articles were written but saving the edition to the database failed.');

    const saved = await db.getDynamicCurrentAffairsEditionByDate(pubDate, true).catch(() => null);
    console.log(`[AutoNewsAgent] Added ${newArticles.length} draft article(s) to ${pubDate}${failures.length ? ` (${failures.length} failed)` : ''}.`);
    return saved || edition;
  }
}

// ─── Groq fallback (OpenAI-compatible API) ──────────────────────────────────

const GROQ_MODELS = ['llama-3.3-70b-versatile', 'openai/gpt-oss-120b', 'qwen/qwen3-32b'];

/** Text from Groq, used when Gemini is exhausted. Returns '' when no Groq key is configured. */
async function groqText(prompt: string, maxTokens: number, timeoutMs: number): Promise<string> {
  const keys = readEnvList('GROQ_API_KEYS', 'GROQ_API_KEY', 'GROQ_KEY');
  if (keys.length === 0) return '';
  const errors: string[] = [];
  for (const model of GROQ_MODELS) {
    for (const key of keys) {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), Math.max(timeoutMs, 60000));
      try {
        const resp = await fetch('https://api.groq.com/openai/v1/chat/completions', {
          method: 'POST',
          headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            model,
            messages: [
              { role: 'system', content: 'You are a careful assistant. Reply with a single valid JSON object only.' },
              { role: 'user', content: prompt },
            ],
            temperature: 0.2,
            max_tokens: Math.min(Math.max(maxTokens, 1024), 16000),
            response_format: { type: 'json_object' },
          }),
          signal: ctrl.signal,
        });
        if (resp.ok) {
          const data: any = await resp.json();
          const text = data.choices?.[0]?.message?.content || '';
          if (text) {
            console.log(`[AutoNewsAgent] Generated with Groq ${model} (${text.length} chars)`);
            return text;
          }
          errors.push(`${model}: empty reply`);
        } else {
          const body = await resp.text().catch(() => '');
          errors.push(`${model} HTTP ${resp.status}: ${body.slice(0, 120).replace(/\s+/g, ' ')}`);
        }
      } catch (err: any) {
        errors.push(`${model}: ${err.message}`);
      } finally {
        clearTimeout(timer);
      }
    }
  }
  throw new Error(errors.join(' | '));
}

/** Run `fn` over items with at most `limit` in flight; a failed item is retried once after a pause. */
async function mapSettledLimit<T, R>(items: T[], limit: number, fn: (item: T, idx: number) => Promise<R>): Promise<PromiseSettledResult<R>[]> {
  const results: PromiseSettledResult<R>[] = new Array(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      try {
        results[i] = { status: 'fulfilled', value: await fn(items[i], i) };
      } catch (first) {
        await new Promise(r => setTimeout(r, 15000));
        try {
          results[i] = { status: 'fulfilled', value: await fn(items[i], i) };
        } catch (err) {
          results[i] = { status: 'rejected', reason: err ?? first };
        }
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}

// ─── Feeds ──────────────────────────────────────────────────────────────────

type SourceGroup = 'PIB' | 'All India Radio' | 'The Hindu' | 'Indian Express';

interface FeedDef {
  source: string;
  group: SourceGroup;
  url: string;
  limit: number;
  hint?: string;
}

const STORIES_PER_EDITION = 6;
const ARTICLE_MIN_WORDS = 400;
const ARTICLE_MAX_WORDS = 500;

const NEWS_FEEDS: FeedDef[] = [
  { source: 'PIB', group: 'PIB', url: 'https://pib.gov.in/RssMain.aspx?ModId=6&Lang=1&Regid=3', limit: 20 },
  { source: 'PIB', group: 'PIB', url: 'https://pib.gov.in/RssMain.aspx?ModId=6&Lang=2&Regid=3', limit: 20 },
  { source: 'All India Radio (National)', group: 'All India Radio', url: 'https://www.newsonair.gov.in/category/national/feed/', limit: 10 },
  { source: 'All India Radio (International)', group: 'All India Radio', url: 'https://www.newsonair.gov.in/category/international/feed/', limit: 10, hint: 'international' },
  { source: 'All India Radio (Business)', group: 'All India Radio', url: 'https://www.newsonair.gov.in/category/business/feed/', limit: 8 },
  { source: 'The Hindu (National)', group: 'The Hindu', url: 'https://www.thehindu.com/news/national/feeder/default.rss', limit: 15 },
  { source: 'The Hindu (International)', group: 'The Hindu', url: 'https://www.thehindu.com/news/international/feeder/default.rss', limit: 10, hint: 'international' },
  { source: 'The Hindu (Economy)', group: 'The Hindu', url: 'https://www.thehindu.com/business/Economy/feeder/default.rss', limit: 8 },
  { source: 'The Hindu (Sci-Tech)', group: 'The Hindu', url: 'https://www.thehindu.com/sci-tech/feeder/default.rss', limit: 8 },
  { source: 'The Hindu (Environment)', group: 'The Hindu', url: 'https://www.thehindu.com/sci-tech/energy-and-environment/feeder/default.rss', limit: 6 },
  { source: 'The Hindu (Editorial)', group: 'The Hindu', url: 'https://www.thehindu.com/opinion/editorial/feeder/default.rss', limit: 5 },
  { source: 'The Hindu (Other States)', group: 'The Hindu', url: 'https://www.thehindu.com/news/national/other-states/feeder/default.rss', limit: 10, hint: 'states incl. Arunachal' },
  { source: 'Indian Express (India)', group: 'Indian Express', url: 'https://indianexpress.com/section/india/feed/', limit: 15 },
  { source: 'Indian Express (Explained)', group: 'Indian Express', url: 'https://indianexpress.com/section/explained/feed/', limit: 10 },
  { source: 'Indian Express (Editorials)', group: 'Indian Express', url: 'https://indianexpress.com/section/opinion/editorials/feed/', limit: 5 },
  { source: 'Indian Express (Patna)', group: 'Indian Express', url: 'https://indianexpress.com/section/cities/patna/feed/', limit: 8, hint: 'Bihar' },
  { source: 'Indian Express (Lucknow)', group: 'Indian Express', url: 'https://indianexpress.com/section/cities/lucknow/feed/', limit: 8, hint: 'Uttar Pradesh' },
];

const BROWSER_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';

async function fetchText(url: string, timeoutMs: number): Promise<string> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { headers: { 'User-Agent': BROWSER_UA, Accept: '*/*' }, signal: controller.signal, redirect: 'follow' });
    if (!res.ok) return '';
    return await res.text();
  } finally {
    clearTimeout(timeoutId);
  }
}

/** Best-effort plain text of a news page, used so Gemini writes from the real report and not just the headline. */
async function fetchArticleText(url: string): Promise<string> {
  if (!/^https?:\/\//.test(url)) return '';
  try {
    const html = await fetchText(url, 9000);
    if (!html) return '';
    const body = (html.match(/<article[\s\S]*?<\/article>/i)?.[0]) || html;
    const paragraphs = Array.from(body.matchAll(/<p[^>]*>([\s\S]*?)<\/p>/gi))
      .map(m => cleanText(m[1]))
      .filter(p => p.length > 60 && !/cookie|subscribe|sign up|download the app|follow us/i.test(p));
    return paragraphs.join('\n').slice(0, 6000);
  } catch {
    return '';
  }
}

function readTag(xml: string, tag: string): string {
  const m = xml.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, 'i'));
  return m ? m[1] : '';
}

function decodeEntities(s: string): string {
  return s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&nbsp;/g, ' ')
    .replace(/&quot;/g, '"')
    .replace(/&apos;|&#039;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}

function cleanText(s: string): string {
  return decodeEntities(decodeEntities(s || '').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
}

function normaliseTitle(s: string): string {
  return (s || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

function slugify(s: string): string {
  return (s || '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s-]/gu, '')
    .replace(/[\s_]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 90);
}

function normaliseCategory(raw: string, items: RawNewsItem[]): 'NATIONAL' | 'INTERNATIONAL' | 'BIHAR' | 'ARUNACHAL' | 'UP' {
  const c = (raw || '').toUpperCase();
  if (c.includes('BIHAR')) return 'BIHAR';
  if (c.includes('ARUNACHAL')) return 'ARUNACHAL';
  if (/\bUP\b|UTTAR|UPPSC/.test(c)) return 'UP';
  if (c.includes('INTER') || c.includes('GLOBAL') || c.includes('WORLD')) return 'INTERNATIONAL';
  if (items.every(i => i.hint === 'international')) return 'INTERNATIONAL';
  return 'NATIONAL';
}

// ─── House-style HTML (matches the manually written articles) ───────────────

interface NoteBlock {
  whyInNews: string[];
  sections: { heading: string; points: string[] }[];
  prelimsFacts: string[];
  mains: string[];
  conclusion: string[];
}

function toLines(v: any): string[] {
  if (Array.isArray(v)) return v.map(x => cleanText(String(x ?? ''))).filter(Boolean);
  if (typeof v === 'string') return v.split(/\n+|(?<=\.)\s+(?=[A-Zऀ-ॿ])/).map(x => cleanText(x.replace(/^[-•*\d.)\s]+/, ''))).filter(Boolean);
  return [];
}

function asNoteBlock(v: any): NoteBlock {
  return {
    whyInNews: toLines(v?.whyInNews),
    sections: (Array.isArray(v?.sections) ? v.sections : [])
      .map((s: any) => ({ heading: cleanText(String(s?.heading || '')), points: toLines(s?.points) }))
      .filter((s: { heading: string; points: string[] }) => s.heading && s.points.length),
    prelimsFacts: toLines(v?.prelimsFacts),
    mains: toLines(v?.mains),
    conclusion: toLines(v?.conclusion),
  };
}

function noteWordCount(n: NoteBlock): number {
  const text = [...n.whyInNews, ...n.sections.flatMap(s => [s.heading, ...s.points]), ...n.prelimsFacts, ...n.mains, ...n.conclusion].join(' ').trim();
  return text ? text.split(/\s+/).length : 0;
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/** Escape, then allow **bold** written by the model. */
function inline(s: string): string {
  return escapeHtml(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
}

const HEADINGS = {
  en: { why: 'Why in News?', prelims: 'Key Facts for Prelims', mains: 'Mains Perspective', conclusion: 'Conclusion', source: 'Source' },
  hi: { why: 'चर्चा में क्यों?', prelims: 'प्रारंभिक परीक्षा के लिए महत्वपूर्ण तथ्य', mains: 'मुख्य परीक्षा दृष्टिकोण', conclusion: 'निष्कर्ष', source: 'स्रोत' },
};

function renderNoteHtml(note: NoteBlock, lang: 'en' | 'hi', sources: { name: string; url: string }[], visual?: any): string {
  const h = HEADINGS[lang];
  const list = (points: string[]) => `<ul>${points.map(p => `<li>${inline(p)}</li>`).join('')}</ul>`;
  const section = (title: string, points: string[]) =>
    points.length ? `<h2><font color="#3b82f6">${escapeHtml(title)}</font></h2>${list(points)}` : '';

  const parts: string[] = [];
  if (note.whyInNews.length) {
    parts.push(`<blockquote><b><font color="#3b82f6">${h.why}</font></b><br>${list(note.whyInNews)}</blockquote>`);
  }
  const noteText = [...note.whyInNews, ...note.sections.flatMap(s => [s.heading, ...s.points]), ...note.conclusion].join(' ');
  const rendered = renderVisualHtml(visual, lang);
  const figure = yearsAreInNote(rendered, noteText) ? rendered : '';
  // Narrow figures float beside a section, so they go before its bullets; wide ones go after it
  const floats = figure.includes('fa-fig-side');
  const figureAt = visualSectionIndex(visual, note.sections.length);
  note.sections.forEach((s, i) => {
    if (figure && i === figureAt && floats) parts.push(figure);
    parts.push(section(s.heading, s.points));
    if (figure && i === figureAt && !floats) parts.push(figure);
  });
  parts.push(section(h.conclusion, note.conclusion));
  if (sources.length) {
    const links = sources
      .map(s => `<a href="${escapeHtml(s.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(s.name)}</a>`)
      .join(', ');
    parts.push(`<p><i>${h.source}: ${links}</i></p>`);
  }
  return parts.filter(Boolean).join('');
}

export const autoNewsAgent = new AutoNewsAgent();
