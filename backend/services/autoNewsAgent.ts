import fs from 'fs';
import path from 'path';
import { db, DynamicCurrentAffairEdition, DynamicCurrentAffairArticle } from '../db';
import { ArticleCoverService, ArticlePicture, coverImageHtml, findContextMap, findPersonPhoto, findPoliticalMap, saveImage } from './articleCoverService';
import { hasDiagram, insertDiagrams, writeDiagrams } from './diagramWriter';
import { VISUAL_PROMPT_JSON, VISUAL_PROMPT_RULES, renderVisualHtml, visualSectionIndex, yearsAreInNote } from './articleVisuals';
import { readEnvList } from './envConfig';
import { BRACKETED_SCRIPT, CHALLENGES_HEADING, NEWS_STYLE_GUIDE, STRAY_SCRIPT, boldLeadLabel, missingChallengesAt, styleProblems } from './newsStyle';
import { isHiddenSource } from './hiddenSources';
import { insertPibPictures, isPibPage, listBackgrounders, pibPictures, pibTables } from './pibMedia';
import { insertNotes, writeNotes } from './revisionNotes';

export interface RawNewsItem {
  source: string;
  /** PIB | All India Radio | The Hindu | Indian Express | Drishti IAS */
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
  private placeRunning = false;
  private alsoRunning = false;
  private placeAttempts = { date: '', count: 0 };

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

  /**
   * Strip code fences and surrounding prose, then JSON.parse the outermost object.
   * AI models sometimes return slightly broken JSON (a missing comma between items,
   * a trailing comma, a raw line break or quote inside a string, or a reply cut off
   * at the token limit). If the plain parse fails, the text is repaired and parsed again.
   */
  public parseJsonObject(text: string): any {
    const raw = String(text || '').trim().replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '').trim();
    const firstBrace = raw.indexOf('{');
    const lastBrace = raw.lastIndexOf('}');
    const tail = firstBrace !== -1 ? raw.substring(firstBrace) : raw;
    const cleaned = firstBrace !== -1 && lastBrace > firstBrace ? raw.substring(firstBrace, lastBrace + 1) : tail;
    try {
      return JSON.parse(cleaned);
    } catch (firstErr) {
      // Also try the whole tail, in case the reply was cut off after the last complete '}'
      for (const candidate of [cleaned, tail]) {
        try {
          const parsed = JSON.parse(repairJson(candidate));
          console.warn('[AutoNewsAgent] AI returned broken JSON; repaired it automatically.');
          return parsed;
        } catch (_) { /* try next */ }
      }
      throw firstErr;
    }
  }

  /** Generate text and parse it as JSON; if the JSON is broken beyond repair, ask the model once more. */
  public async generateJson(prompt: string, maxOutputTokens: number, timeoutMs: number): Promise<any> {
    const first = await this.generateGeminiText(prompt, maxOutputTokens, timeoutMs);
    try {
      return this.parseJsonObject(first);
    } catch (err: any) {
      console.warn('[AutoNewsAgent] Could not parse AI JSON, asking once more:', err?.message);
      const retry = await this.generateGeminiText(
        `${prompt}\n\nIMPORTANT: Your previous reply was not valid JSON (${String(err?.message || '').slice(0, 120)}). Reply again with ONLY one valid JSON object: a comma between all items, double quotes inside text escaped as \\", no trailing commas, no text outside the JSON.`,
        maxOutputTokens, timeoutMs
      );
      return this.parseJsonObject(retry);
    }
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
    items.push(...await fetchDrishtiState(date));
    items.unshift(...await fetchBackgrounders(d => d === date));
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
    // Drishti State PCS pages of today and yesterday (IST)
    const ist = (t: number) => new Date(t).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
    const drishti = (await Promise.all([ist(Date.now()), ist(Date.now() - 24 * 3600 * 1000)].map(d => fetchDrishtiState(d)))).flat()
      .filter((item, i, all) => all.findIndex(x => x.link === item.link) === i);
    rawItems.push(...drishti);
    // First, so that they are among the headlines the editor reads
    rawItems.unshift(...await fetchBackgrounders(d => d >= ist(cutoff)));
    console.log(`[AutoNewsAgent] Feed items → ${summary}, Drishti State PCS:${drishti.length}`);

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
   * Pick one place from the day's headlines, read its Wikipedia article and write a
   * "Place in News: <Place>" note from those facts, then have the note checked against them.
   * Returns null when no suitable place (with a Wikipedia article) is in the news.
   */
  public async writePlaceInNews(rawFeeds: RawNewsItem[], allEditions: DynamicCurrentAffairEdition[], pubDate: string, idx: number = 0):
    Promise<{ note: any; items: RawNewsItem[]; category: string; angle: string } | null> {
    const since = new Date(Date.parse(pubDate) - 45 * 24 * 3600 * 1000).toISOString().slice(0, 10);
    const recentPlaces = allEditions
      .filter(e => e.publishDate >= since && e.publishDate <= pubDate)
      .flatMap(e => (e.articles || []).filter(isPlaceArticle).map(a => a.title.replace(/^place in news\s*:\s*/i, '')))
      .slice(0, 40);
    const digest = rawFeeds.slice(0, 140).map((f, i) =>
      `${i + 1}. [${f.source}${f.hint ? ` | ${f.hint}` : ''}] ${f.title}${f.description ? ` — ${f.description.slice(0, 160)}` : ''}`
    ).join('\n');

    const pick = await this.generateJson(`You choose the "Places in News" topic for ${pubDate} for UPSC / BPSC / UPPSC aspirants.
From the headlines below, pick ONE geographic place that is named in a headline and is in the news today: a country, Indian state or district, region, sea, gulf, strait, river, lake, mountain range or pass, island, national park, tiger reserve or wetland.
- Prefer places an exam would ask about: conflict zones and chokepoints, India's neighbours and partners, new Ramsar sites or protected areas, places hit by disasters, places in Bihar or Uttar Pradesh.
- The reason it is in the news must matter for the exam: diplomacy or agreements, conflict or security, disasters or climate, environment and wildlife, economy, trade routes, elections or political change abroad. Never pick a place because of sports, films, celebrities, crime or accidents.
- Do not pick a city unless nothing else fits. Do not pick: ${recentPlaces.length ? recentPlaces.map(p => `"${p}"`).join(', ') : 'none'}.
Return ONLY JSON:
{ "items": [12], "place": "<exact English Wikipedia article title, e.g. Strait of Hormuz, Kyrgyzstan, Wayanad district>", "place_hi": "<the place's name in Hindi, e.g. होर्मुज़ जलडमरूमध्य>", "country": "<for a country: the same name; otherwise the country it lies in or borders most, e.g. Iran for Strait of Hormuz, India for Wayanad district>", "kind": "country | state | district | region | sea | strait | river | lake | mountain | island | protected area", "category": "NATIONAL | INTERNATIONAL | BIHAR | UP | ARUNACHAL", "angle": "one line: why it is in the news" }

Headlines:
${digest}`, 800, 45000);

    const name = cleanText(String(pick?.place || ''));
    if (!name) return null;
    if (recentPlaces.some(p => p.toLowerCase() === name.toLowerCase())) return null;
    const wiki = await wikipediaFacts(name);
    if (!wiki) {
      console.warn(`[AutoNewsAgent] Places in News: no Wikipedia article for "${name}", skipped.`);
      return null;
    }
    const items = (Array.isArray(pick?.items) ? pick.items : [pick?.items])
      .map((n: any) => Number(n)).filter((n: number) => n >= 1 && n <= rawFeeds.length)
      .slice(0, 2).map((n: number) => rawFeeds[n - 1]);
    const angle = cleanText(String(pick?.angle || '')) || `${wiki.title} in the news`;
    const kind = cleanText(String(pick?.kind || 'place'));

    let note = await this.writeStoryNote(items, angle, idx, { name: wiki.title, kind, reference: wiki.text });
    note = await this.checkPlaceFacts(note, wiki.text, items);
    note.type = 'place';
    note.map = wiki.title;
    note.__placeName = wiki.title;
    note.__country = cleanText(String(pick?.country || '')) || undefined;
    note.__kind = kind;
    note.__reference = { name: `Wikipedia: ${wiki.title}`, url: wiki.url };
    note.title = `Place in News: ${wiki.title}`;
    note.title_hi = `चर्चित स्थान: ${cleanText(String(pick?.place_hi || '')) || wiki.title}`;
    return { note, items, category: String(pick?.category || 'INTERNATIONAL'), angle };
  }

  /**
   * "Also in News" (like the closing section of a daily news digest): 4–6 short prelims notes on the day's
   * other exam-relevant headlines, each a heading, the news peg and 2–3 facts. One article, both languages.
   */
  public async writeAlsoInNews(rawFeeds: RawNewsItem[], recentTitles: string[]): Promise<{ note: any; items: RawNewsItem[] } | null> {
    // Drishti State PCS items only feed the Bihar and UP state specials, where the note is checked for copied text
    const pool = rawFeeds.filter(f => f.sourceGroup !== 'Drishti IAS').slice(0, 140);
    if (pool.length < ALSO_IN_NEWS_MIN) return null;
    const digest = pool.map((f, i) =>
      `${i + 1}. [${f.source}${f.hint ? ` | ${f.hint}` : ''}] ${f.title}${f.description ? ` — ${f.description.slice(0, 160)}` : ''}`
    ).join('\n');
    const pick = await this.generateJson(`You pick the "Also in News" items of a daily current-affairs digest for UPSC / BPSC / UPPSC aspirants.
From the headlines below, pick ${ALSO_IN_NEWS_MIN} to ${ALSO_IN_NEWS_MAX} DIFFERENT short news items that give a crisp Prelims fact: a new scheme, portal or mission, an index or report ranking, a species, protected area or GI tag, a defence exercise, missile or ship, a space mission, an international body or grouping, a treaty or convention, an Article or Act in the news, an award, a festival or heritage site.
- Each item must be a separate topic; no crime, accidents, party politics, sports results or celebrities.
- Do not pick a topic already covered recently: ${recentTitles.length ? recentTitles.slice(0, 40).map(t => `"${t}"`).join('; ') : 'none'}.
Return ONLY JSON: { "items": [ { "n": 12, "topic": "<the subject in 2-6 words, e.g. Alliance of Sahel States>" } ] }

Headlines:
${digest}`, 1200, 45000);
    const chosen = (Array.isArray(pick?.items) ? pick.items : [])
      .map((x: any) => ({ n: Number(x?.n), topic: cleanText(String(x?.topic || '')) }))
      .filter((x: { n: number; topic: string }) => x.n >= 1 && x.n <= pool.length && x.topic)
      .filter((x: { n: number }, i: number, all: { n: number }[]) => all.findIndex(y => y.n === x.n) === i)
      .slice(0, ALSO_IN_NEWS_MAX);
    if (chosen.length < ALSO_IN_NEWS_MIN) return null;

    const items: RawNewsItem[] = chosen.map((x: { n: number }) => pool[x.n - 1]);
    const texts = await Promise.all(items.map(it => sourceText(it)));
    const material = items.map((it, i) =>
      `ITEM ${i + 1} — topic: ${chosen[i].topic}\nSource: ${it.source}\nHeadline: ${it.title}\nBlurb: ${it.description}\nText: ${(texts[i] || '(not available)').slice(0, 2500)}`
    ).join('\n\n');

    const prompt = `Write the "Also in News" section of the Final Attempt daily current affairs for UPSC / BPSC / UPPSC aspirants, in BOTH English and Hindi.
It has one short note per item below, in the same order. Each note:
- "heading": the topic as a crisp noun phrase (e.g. "Alliance of Sahel States", "Tariff-Rate Quotas"), not a news headline.
- "points": 3 or 4 points, 60–110 words for the note in all:
  1. The news peg in one plain sentence: what happened, with the key name in **bold** (no label).
  2–4. Prelims facts, each "**<Label>:** <fact>", e.g. "**Established:** …", "**Members:** …", "**Nodal Ministry:** …", "**Objective:** …", "**Constitutional provision:** Article …", "**Habitat:** …". Put numbers, years and names in **bold**.
Use ONLY facts from the item's text and well-established static facts (founding year, headquarters, members, Articles, Acts). Never invent numbers, dates or names about the news itself; leave a fact out when unsure.
The Hindi notes ("hi") cover exactly the same items in the same order, in natural Hindi with Hindi labels (e.g. "**स्थापना:**").

Return ONLY JSON:
{
  "en": { "sections": [ { "heading": "…", "points": ["<news peg>", "**<Label>:** …", "**<Label>:** …"] } ] },
  "hi": { "sections": [ { "heading": "…", "points": ["…", "**<लेबल>:** …"] } ] }
}

Items:
${material}`;
    const note = await this.generateJson(prompt, 9000, 90000);
    const en = asNoteBlock(note?.en);
    if (en.sections.length < ALSO_IN_NEWS_MIN) return null;
    note.__alsoInNews = true;
    note.title = 'Also in News';
    note.title_hi = 'अन्य चर्चित खबरें';
    note.summary = `Short notes: ${en.sections.map(s => s.heading).join(', ')}.`;
    note.summary_hi = `संक्षिप्त नोट्स: ${asNoteBlock(note?.hi).sections.map(s => s.heading).join(', ') || en.sections.map(s => s.heading).join(', ')}।`;
    note.tags = ['Prelims'];
    note.map = null;
    note.type = 'standard';
    // an item without a matching Hindi note would break the side-by-side order: drop "hi" then
    if (asNoteBlock(note?.hi).sections.length !== en.sections.length) delete note.hi;
    return { note, items };
  }

  /**
   * Second pass for "Places in News": every fact about the place must be in the reference text or the
   * news; the model removes or corrects the rest and returns the same JSON. Keeps the draft when the
   * check does not return a usable note.
   */
  private async checkPlaceFacts(note: any, reference: string, items: RawNewsItem[]): Promise<any> {
    try {
      const news = items.map(i => `${i.title} — ${i.description}`).join('\n');
      const checked = await this.generateJson(`You are the fact-checker of a "Places in News" study note.
Check every intro line, point, sub-point, box point and diagram item of BOTH "en" and "hi" against the REFERENCE and the NEWS below.
- Keep a statement only if the REFERENCE or the NEWS supports it. Correct wrong numbers, names, directions and neighbours using the REFERENCE. Delete what neither supports.
- Do not add new facts, do not change the structure, the bold labels or the field names, and keep "en" and "hi" matching.
- Return ONLY the corrected JSON, complete, in exactly the same shape.

NOTE:
${JSON.stringify(note)}

NEWS:
${news || '(none)'}

REFERENCE:
${reference}`, 12000, 90000);
      const block = asNoteBlock(checked?.en);
      if (block.intro.length && block.sections.length >= 2 && noteWordCount(block) >= ARTICLE_MIN_WORDS / 2) return checked;
    } catch (err: any) {
      console.warn('[AutoNewsAgent] Places in News fact-check failed, keeping the draft:', err.message);
    }
    return note;
  }

  /**
   * Daily scheduler: once today's (IST) edition has articles, add a "Place in News" draft if it has none.
   * Never creates an edition on its own, and gives up for the day after three failed tries.
   */
  public async ensureDailyPlaceInNews(): Promise<{ status: string; date: string; title?: string }> {
    const date = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
    const edition = await db.getDynamicCurrentAffairsEditionByDate(date, true).catch(() => null);
    if (!edition || !(edition.articles || []).length) return { status: 'no-edition', date };
    if ((edition.articles || []).some(isPlaceArticle) && (edition.articles || []).some(isAlsoInNewsArticle)) return { status: 'exists', date };
    if (this.placeAttempts.date !== date) this.placeAttempts = { date, count: 0 };
    if (this.placeAttempts.count >= 3 || this.placeRunning) return { status: 'skipped', date };
    this.placeAttempts.count++;
    const saved = await this.generateDailyEdition(date, true, { onlyPlace: true });
    const added = (saved.articles || []).filter(a => isPlaceArticle(a) || isAlsoInNewsArticle(a));
    return { status: added.length ? 'created' : 'none', date, title: added.map(a => a.title).join(' + ') };
  }

  /**
   * Write one story in the house style (bilingual JSON note). One retry when the reply does not
   * follow the style. Public so the style can be tried on live news without saving anything.
   */
  public async writeStoryNote(items: RawNewsItem[], angle: string, idx: number = 0, place?: PlaceBrief): Promise<any> {
    const sourceTexts = await Promise.all(items.slice(0, 2).map(it => sourceText(it)));
    const coachingTexts = items.slice(0, 2).map((it, i) => (it.sourceGroup === 'Drishti IAS' ? sourceTexts[i] : '')).filter(Boolean);
    const material = items.map((it, i) =>
      `SOURCE ${i + 1}: ${it.source}\nHeadline: ${it.title}\nBlurb: ${it.description}\nLink: ${it.link}\nText: ${(sourceTexts[i] || '(not available)').slice(0, 5000)}`
    ).join('\n\n') + (place ? `\n\nREFERENCE (Wikipedia article "${place.name}", for the facts about the place only):\n${place.reference}` : '');

    const tables = (await Promise.all(items.slice(0, 2).map(it => pibTables(it.link).catch(() => '')))).filter(Boolean).join('\n\n');

    const writerPrompt = `Write one current-affairs note for UPSC / BPSC / UPPSC aspirants in the Final Attempt "News Today" style, in BOTH English and Hindi.
Use ONLY facts from the source material below, plus well-established static facts (constitutional provisions, Acts, institutions, earlier schemes). Never invent numbers, dates, names or quotes about the news itself. Exam angle: ${angle || 'general studies'}.
LENGTH: the English note ("en": intro, all points, conclusion and box together) must be ${ARTICLE_MIN_WORDS}–${ARTICLE_MAX_WORDS} words. The Hindi note covers the same content at similar length.

${NEWS_STYLE_GUIDE}
${place ? placeRules(place) : ''}
${coachingTexts.length ? OWN_WORDS_RULE : ''}

Other fields:
- type: "place" for a place in news, "personality" for a person in news, otherwise "standard".
- map: the place whose locator map helps the reader (country, Indian state or district, sea, strait), as its English Wikipedia name (e.g. "Turkey", "Wayanad", "Strait of Hormuz"). Give it for every "place" note and for international, border, disaster or environment news tied to one place; otherwise null.
- person: for a "personality" note, the person's name as on English Wikipedia; otherwise null.
- Headings never mention exams (no "UPSC Connect", "Exam Relevance" or "Prelims Facts").
${VISUAL_PROMPT_RULES}
${tables ? `- The release has the data tables given at the end. When one of them has figures worth learning (states, years, categories), show it as ONE "comparison" visual: a clear title, 2–4 columns, its 4–8 most important rows, every figure copied exactly. Such a table need not be repeated in the points.\n` : ''}
Return ONLY JSON:
{
  "title": "Short exam-style headline in English (no clickbait, max 12 words)",
  "title_hi": "हिंदी शीर्षक",
  "summary": "2-sentence English summary",
  "summary_hi": "2 वाक्यों का हिंदी सारांश",
  "tags": ["GS2", "Polity", "Prelims"],
  "kind": "report | scheme | bill | judgment | bilateral | international | science | environment | institution | economy | place | personality",
  "type": "standard | place | personality",
  "map": null,
  "person": null,
  "imageSearch": "2-4 plain English words to find a real photo of the subject (e.g. 'container port India', 'Supreme Court of India')",
  "imagePrompt": "one sentence describing a realistic background photo for this news, with no text in it",
${VISUAL_PROMPT_JSON}
  "en": {
    "intro": ["<news peg, 1–2 sentences, key name in **bold**>", "<optional one context sentence>"],
    "sections": [
    { "heading": "About <Subject>", "points": ["<plain one-sentence definition with **key term** in bold>", "**<Label>:** <fact with **number** or **name** in bold>", { "text": "**<Label>:** <fact>", "sub": ["E.g., <concrete example>"] }] },
    { "heading": "<Significance / Key Provisions / Implications for India …>", "points": ["**<Label>:** …", "**Others:** …, …, etc."] },
    { "heading": "Concerns and Challenges", "points": ["**<Label>:** <what the difficulty is and why it matters>"] },
    { "heading": "Way Forward", "points": ["**<Label>:** <what should be done about it>"] }
    ],
    "conclusion": ["<1–2 sentence closing paragraph with the key idea in **bold**>"],
    "box": { "heading": "<Initiatives Taken / About <related body> / Key Judgments>", "points": ["**<Label>:** …"] }
  },
  "hi": { "intro": ["…"], "sections": [{ "heading": "…", "points": ["**<लेबल>:** …"] }], "conclusion": ["…"], "box": { "heading": "…", "points": ["…"] } }
}

Source material:
${material}${tables ? `\n\nDATA TABLES OF THE RELEASE:\n${tables}` : ''}`;

    let note = await this.generateJson(writerPrompt, 12000, 90000);
    // One retry when the reply does not read like the house style (too short, no bold labels, no data, no conclusion)
    const firstBlock = asNoteBlock(note?.en);
    checkTables(note, tables);
    // a place note lists plain facts (capital, neighbours), so it is not held to the example / explanation checks
    const styleOpts = { requireExample: !place, requireExplained: !place };
    const problems = [...styleProblems(firstBlock, noteWordCount(firstBlock), ARTICLE_MIN_WORDS, ARTICLE_MAX_WORDS, styleOpts), ...visualProblems(note, firstBlock)];
    if (problems.length) {
      console.log(`[AutoNewsAgent] Story ${idx + 1} needs a rewrite: ${problems.join('; ')}`);
      const retry = await this.generateGeminiText(
        `${writerPrompt}

IMPORTANT: your previous attempt did not follow the style: ${problems.join('; ')}. Write the complete note again, following every rule above.`,
        12000, 90000
      ).then(t => this.parseJsonObject(t)).catch(() => null);
      const retryBlock = asNoteBlock(retry?.en);
      checkTables(retry, tables);
      const retryProblems = [...styleProblems(retryBlock, noteWordCount(retryBlock), ARTICLE_MIN_WORDS, ARTICLE_MAX_WORDS, styleOpts), ...visualProblems(retry, retryBlock)];
      if (retry && retryProblems.length < problems.length) note = retry;
    }

    // A note from a coaching site's text must be in our own words: one rewrite, else the story is dropped
    if (coachingTexts.length) {
      const share = copiedShare(noteText(asNoteBlock(note?.en)), coachingTexts.join('\n'));
      if (share > MAX_COPIED_SHARE) {
        console.log(`[AutoNewsAgent] Story ${idx + 1} repeats ${Math.round(share * 100)}% of the Drishti text; rewriting.`);
        const retry = await this.generateGeminiText(
          `${writerPrompt}

IMPORTANT: your previous attempt copied whole phrases from the coaching-site source. Write the complete note again: same facts, but every sentence, heading and example in your own words and order.`,
          12000, 90000
        ).then(t => this.parseJsonObject(t)).catch(() => null);
        const retryShare = retry ? copiedShare(noteText(asNoteBlock(retry.en)), coachingTexts.join('\n')) : 1;
        if (retryShare > MAX_COPIED_SHARE) throw new Error(`the note repeats ${Math.round(retryShare * 100)}% of the Drishti text`);
        note = retry;
      }
    }
    checkTables(note, tables);
    return this.withChallenges(note, material);
  }

  /** The useful infographics of PIB releases, saved on our own server. Public so it can be tried without saving an article. */
  public async findPibPictures(links: string[], title: string, headings: string[], store: (name: string, data: Buffer) => Promise<string> = saveImage, patient = true) {
    const { geminiVision } = await import('./pyqImporter'); // it uses this agent, so it cannot be loaded at the top
    return pibPictures(links, { title, headings }, (prompt, images) => geminiVision(prompt, images, 4000, 25000, PICTURE_MODELS), store, patient);
  }

  /**
   * A note that gives a way forward also says what the challenges are. When the writer left them out, only that
   * section is written and put before the way forward, in both languages; the rest of the note stays as it is.
   */
  public async withChallenges(note: any, material: string): Promise<any> {
    const en: any[] = Array.isArray(note?.en?.sections) ? note.en.sections : [], hi: any[] = Array.isArray(note?.hi?.sections) ? note.hi.sections : [];
    const at = missingChallengesAt(en.map(s => String(s?.heading || '')));
    if (at < 0) return note;
    try {
      const { en: points, hi: pointsHi } = await this.challengePoints(JSON.stringify({ title: note.title, intro: note.en.intro, sections: en }), material);
      if (points.length < 2) throw new Error('too few points came back');
      en.splice(at, 0, { heading: CHALLENGES_HEADING.en, points });
      const atHi = missingChallengesAt(hi.map(s => String(s?.heading || '')));
      if (hi.length && pointsHi.length >= 2) hi.splice(atHi >= 0 ? atHi : Math.min(at, hi.length), 0, { heading: CHALLENGES_HEADING.hi, points: pointsHi });
    } catch (err: any) {
      console.warn(`[AutoNewsAgent] "${note.title}" stays without a challenges section:`, err?.message || err);
    }
    return note;
  }

  /**
   * The AI sometimes puts letters of another script inside a Hindi word ("मौصमी"). Has only those texts of the note
   * written again, and changes nothing else. A point that is still wrong after two tries is left out.
   * `lines` gives the whole line around a text that is only a part of one.
   */
  public async fixStrayLetters(note: any, lines?: Map<string, string>): Promise<void> {
    type Slot = { get: () => string; set: (v: string) => void; drop?: () => void };
    const find = () => {
      const slots: Slot[] = [];
      const walk = (o: any, inText: boolean) => {
        for (const k of Object.keys(o)) {
          const v = o[k];
          if (typeof v === 'string' && STRAY_SCRIPT.test(v)) {
            slots.push({ get: () => o[k], set: x => { o[k] = x; }, drop: inText && Array.isArray(o) && o.length > 1 ? () => { o.splice(o.indexOf(v), 1); } : undefined });
          } else if (v && typeof v === 'object') walk(v, inText || k === 'en' || k === 'hi');
        }
      };
      if (note && typeof note === 'object') walk(note, false);
      return slots;
    };
    const numbers = (s: string) => (s.replace(/[०-९]/g, d => String(d.charCodeAt(0) - 0x966)).match(/\d+/g) || []).sort().join();

    // A foreign letter shown in brackets, such as the shape of a river bend, only needs the brackets taken out
    find().forEach(s => s.set(s.get().replace(BRACKETED_SCRIPT, '')));

    for (let round = 0; round < 2; round++) {
      const slots = find();
      if (!slots.length) return;
      try {
        const reply = await this.generateJson(`Each text below has letters of a wrong script (Arabic, Chinese, Bengali or another) inside Hindi or English words by mistake.
Correct only those words, listed as "wrong" with each text; write the plain Hindi word that fits when the meaning is another language's. A Hindi text must be entirely in Devanagari, apart from English names and abbreviations already in it; an English text entirely in Latin letters.
Keep every other word, number, punctuation mark and ** exactly as it is. Example: "मौصमी मछली" becomes "मौसमी मछली".${lines ? '\nA text can be only a part of a line. "line" shows the whole line, so that the corrected words fit its grammar; return the corrected text alone, never the line.' : ''}
Return ONLY JSON: {"texts":["<text 1 corrected>","<text 2 corrected>"]}, with all ${slots.length} texts in the same order.

${JSON.stringify(slots.map(s => ({ text: s.get(), line: lines?.get(s.get()), wrong: s.get().split(/[\s*()]+/).filter(w => STRAY_SCRIPT.test(w)) })), null, 1)}`, 6000, 60000);
        const texts = Array.isArray(reply?.texts) && reply.texts.length === slots.length ? reply.texts : [];
        slots.forEach((s, i) => {
          const old = s.get(), now = String(texts[i] ?? '').replace(/\u3002/g, /[\u0900-\u097F]/.test(old) ? '।' : '.').trim();
          const same = now.length > old.length * 0.8 - 8 && now.length < old.length * 1.25 + 5 && numbers(now) === numbers(old);
          if (now && same && !STRAY_SCRIPT.test(now)) s.set(now);
        });
      } catch (err: any) {
        console.warn('[AutoNewsAgent] Could not correct stray letters:', err?.message || err);
      }
    }
    for (const s of find().reverse()) { // from the end, so that the places of the others do not move
      console.warn(`[AutoNewsAgent] Stray letters remain${s.drop ? ', point left out' : ''}: ${s.get().slice(0, 120)}`);
      s.drop?.();
    }
    // The English title is used instead
    if (STRAY_SCRIPT.test(String(note?.title_hi || ''))) note.title_hi = '';
  }

  /** 3–5 points on the challenges behind one note, in both languages, for the section before its way forward. */
  public async challengePoints(noteText: string, material = ''): Promise<{ en: NotePoint[]; hi: NotePoint[] }> {
    const prompt = `This current-affairs note for UPSC / State PCS aspirants has a way forward but does not say what the challenges are. Write the missing section, in BOTH English and Hindi.
- 3 to 5 points on what makes THIS issue hard, as far as they apply: gaps in funding, staff, law, data, technology, federal coordination, equity, environment, geopolitics.
- Each point is 15–40 words, starts with a bold label of 1–4 words and a colon ("**Funding Gap:** …"), explains the difficulty and why it matters, and puts 1–2 key terms in **bold**.
- Use only facts from the note and the source, plus well-established static facts. Never invent numbers, dates or quotes. State general difficulties without numbers.
- Do not repeat points of the note. Neutral tone, no opinions. The Hindi points say the same in natural exam Hindi (Devanagari).
- Name the problems that the way forward answers.
Return ONLY JSON: {"en":["**<Label>:** …"],"hi":["**<लेबल>:** …"]}

The note:
${noteText}
${material ? `\nSource:\n${material.slice(0, 6000)}` : ''}`;
    const ask = async () => { const r = await this.generateJson(prompt, 3000, 60000); return { en: toPoints(r?.en).slice(0, 5), hi: toPoints(r?.hi).slice(0, 5) }; };
    const stray = (p: NotePoint) => STRAY_SCRIPT.test([p.text, ...p.sub].join(' '));
    let points = await ask();
    if ([...points.en, ...points.hi].some(stray)) points = await ask().catch(() => points);
    return { en: points.en.filter(p => !stray(p)), hi: points.hi.filter(p => !stray(p)) };
  }

  /**
   * Build a DRAFT daily edition from today's feeds:
   *  1. pick the most exam-relevant stories (one Gemini call),
   *  2. write each story bilingually in our house structure (one call per story, in parallel),
   *  3. render the HTML ourselves so every article looks like the manually written ones,
   *  4. add the new articles to that date's edition without touching articles already there.
   */
  public async generateDailyEdition(targetDate?: string, asDraft: boolean = true, options: { onlyPlace?: boolean } = {}): Promise<DynamicCurrentAffairEdition> {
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
Below are the headlines for ${pubDate} from PIB, All India Radio, The Hindu and Indian Express, and the Bihar and Uttar Pradesh items of the Drishti IAS State PCS page (use those only for the BIHAR and UP state specials).

Pick the ${STORIES_PER_EDITION} stories that are MOST useful for these exams (Prelims facts or Mains GS-1/2/3/4 analysis):
- Prefer: government schemes and policies, PIB releases, constitutional/legal developments, Supreme Court rulings, economy and RBI, international relations and summits, environment and biodiversity, science and technology, defence, reports and indices, Bihar / Uttar Pradesh / Arunachal state developments.
- Reject: crime, accidents, weather alerts, party politics and blame games, elections gossip, celebrities, sports results, live blogs, opinion with no factual peg.
- The items marked "PIB explainer" explain one topic with official data, tables and graphics. Pick one of them when it has exam value and is not covered already, and list it together with any headline on the same topic.
- Include at least one INTERNATIONAL story if any is relevant.
- STATE SPECIAL (for BPSC, UPPSC and APPSC aspirants): IN ADDITION to the ${STORIES_PER_EDITION} stories, pick ONE story each for Bihar (category BIHAR), Uttar Pradesh (category UP) and Arunachal Pradesh (category ARUNACHAL) when a headline about that state has exam value: a state scheme, policy, law or cabinet decision, budget or economy, infrastructure, culture, heritage or festivals, tribes, environment, wildlife or protected areas, state institutions or appointments. Skip a state when its only headlines are crime, accidents or party politics.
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
category is exactly one of: NATIONAL, INTERNATIONAL, BIHAR, UP, ARUNACHAL (use BIHAR, UP and ARUNACHAL only for the state-special stories). importance is HIGH, MEDIUM or LOW.

Headlines:
${digest}`;

    // "Places in News" only (the daily scheduler): no story selection, just today's place
    const selection = options.onlyPlace ? null : await this.generateJson(selectionPrompt, 2500, 45000);
    const stories: { items: number[]; category: string; importance: string; angle: string }[] =
      (Array.isArray(selection?.stories) ? selection.stories : [])
        .map((s: any) => ({
          items: (Array.isArray(s.items) ? s.items : [s.items]).map((n: any) => Number(n)).filter((n: number) => n >= 1 && n <= rawFeeds.length),
          category: String(s.category || 'NATIONAL'),
          importance: String(s.importance || 'MEDIUM'),
          angle: String(s.angle || ''),
        }))
        .filter((s: { items: number[] }) => s.items.length > 0);
    // the main stories, then at most one state special per state
    const stateSeen = new Set<string>();
    const isState = (s: { category: string }) => STATE_SPECIALS.includes(s.category.toUpperCase());
    // Drishti State PCS items are for the Bihar and UP state specials only
    for (const s of stories) {
      if (!['BIHAR', 'UP'].includes(s.category.toUpperCase())) s.items = s.items.filter(n => rawFeeds[n - 1]?.sourceGroup !== 'Drishti IAS');
    }
    stories.splice(0, stories.length, ...stories.filter(s => s.items.length > 0));
    stories.splice(0, stories.length, ...[
      ...stories.filter(s => !isState(s)).slice(0, STORIES_PER_EDITION),
      ...stories.filter(s => {
        const c = s.category.toUpperCase();
        if (!isState(s) || stateSeen.has(c)) return false;
        stateSeen.add(c);
        return true;
      }),
    ]);

    if (stories.length === 0 && !options.onlyPlace) {
      throw new Error('Gemini did not select any exam-relevant story from today\'s feeds. Try again in a while.');
    }

    // ── Stage 2: write each story (parallel, best effort) ──
    // Two at a time (free-tier keys allow only a few requests per minute), one retry per story
    const written = await mapSettledLimit(stories, 2, async (story, idx) => {
      const items = story.items.map(n => rawFeeds[n - 1]);
      const note = await this.writeStoryNote(items, story.angle, idx);
      return { story, items, note, idx };
    });

    // ── One "Places in News" note a day, written from Wikipedia facts and checked against them ──
    const hasPlace = (existingEdition?.articles || []).some(isPlaceArticle);
    if (!hasPlace && !this.placeRunning) {
      this.placeRunning = true;
      try {
        const place = await this.writePlaceInNews(rawFeeds, allEditions, pubDate, stories.length);
        if (place) {
          written.push({
            status: 'fulfilled',
            value: { story: { items: [], category: place.category, importance: 'MEDIUM', angle: place.angle }, items: place.items, note: place.note, idx: stories.length },
          });
        }
      } catch (err: any) {
        console.warn('[AutoNewsAgent] Places in News failed:', err.message);
        written.push({ status: 'rejected', reason: new Error(`Places in News: ${err.message}`) });
      } finally {
        this.placeRunning = false;
      }
    }

    // ── "Also in News": short prelims notes on other headlines of the day, shown after Places in News ──
    const hasAlso = (existingEdition?.articles || []).some(isAlsoInNewsArticle);
    if (!hasAlso && !this.alsoRunning) {
      this.alsoRunning = true;
      try {
        const used = new Set<RawNewsItem>(written.flatMap(w => (w.status === 'fulfilled' ? w.value.items : [])));
        const also = await this.writeAlsoInNews(rawFeeds.filter(f => !used.has(f)), recentTitles);
        if (also) {
          written.push({
            status: 'fulfilled',
            value: { story: { items: [], category: 'NATIONAL', importance: 'MEDIUM', angle: 'Also in News' }, items: also.items, note: also.note, idx: stories.length + 1 },
          });
        }
      } catch (err: any) {
        console.warn('[AutoNewsAgent] Also in News failed:', err.message);
        written.push({ status: 'rejected', reason: new Error(`Also in News: ${err.message}`) });
      } finally {
        this.alsoRunning = false;
      }
    }

    const failures = written.filter(w => w.status === 'rejected').map(w => (w as PromiseRejectedResult).reason?.message || 'unknown error');
    if (failures.length) console.warn(`[AutoNewsAgent] ${failures.length} story write-up(s) failed:`, failures.join(' | '));

    const editionId = existingEdition?.id || ''; // the server gives a new day its own id
    const usedSlugs = new Set((existingEdition?.articles || []).map(a => a.slug));
    const existingTitleKeys = new Set((existingEdition?.articles || []).map(a => normaliseTitle(a.title)));

    await Promise.all(written.map(w => (w.status === 'fulfilled' ? this.fixStrayLetters(w.value.note) : null)));

    const newArticles: DynamicCurrentAffairArticle[] = [];
    for (const w of written) {
      if (w.status !== 'fulfilled') continue;
      const { story, items, note, idx } = w.value;
      const en = asNoteBlock(note?.en);
      const hi = asNoteBlock(note?.hi);
      const title = cleanText(String(note?.title || items[0]?.title || '')).slice(0, 140);
      const isAlso = !!note?.__alsoInNews;
      if (!title || (!en.intro.length && !isAlso)) continue;
      if (existingTitleKeys.has(normaliseTitle(title))) continue;

      let slug = (isAlso ? `also-in-news-${pubDate}` : slugify(title)) || `article-${Date.now()}-${idx}`;
      while (usedSlugs.has(slug)) slug = `${slug}-${Math.random().toString(36).slice(2, 5)}`;
      usedSlugs.add(slug);

      // Drishti IAS is background reading only: never named as a source, tag or link on the site
      const sourceNames = Array.from(new Set(items.map(i => i.sourceGroup))).filter(s => !isHiddenSource(s));
      const sourceLinks = items.filter(i => i.link && !isHiddenSource(i.source) && !isHiddenSource(i.link)).map(i => ({ name: i.source, url: i.link }));
      // The Wikipedia page a Place in News note was checked against is not listed: the Source line names only the news
      const hasHindi = hi.intro.length > 0 || (isAlso && hi.sections.length > 0);
      const titleHi = cleanText(String(note?.title_hi || '')) || title;
      const summary = cleanText(String(note?.summary || items[0]?.description || ''));
      const summaryHi = cleanText(String(note?.summary_hi || '')) || summary;
      const tags = Array.isArray(note?.tags) ? note.tags.map((t: any) => cleanText(String(t))).filter((t: string) => t && !isHiddenSource(t)).slice(0, 8) : [];
      const words = noteWordCount(en);

      newArticles.push({
        id: `auto-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
        editionId,
        slug,
        title,
        title_hi: titleHi,
        summary,
        summary_hi: summaryHi,
        content: renderNoteHtml(en, 'en', sourceLinks, noteVisuals(note)),
        content_hi: hasHindi ? renderNoteHtml(hi, 'hi', sourceLinks, noteVisuals(note)) : renderNoteHtml(en, 'en', sourceLinks, noteVisuals(note)),
        category: normaliseCategory(story.category, items),
        publishStatus: asDraft ? 'DRAFT' : 'PUBLISHED',
        publishedDate: pubDate,
        readingTime: `${Math.max(2, Math.round(words / 180))} min read`,
        importance: (['HIGH', 'MEDIUM', 'LOW'].includes(story.importance.toUpperCase()) ? story.importance.toUpperCase() : 'MEDIUM') as 'HIGH' | 'MEDIUM' | 'LOW',
        publish_target: 'both',
        language: 'bilingual',
        whyInNews: isAlso ? en.sections.map(s => s.heading).join('; ') : en.intro.join('\n'),
        keyHighlights: en.sections.map(s => `${s.heading}: ${s.points.map(p => p.text).join(' ')}`).join('\n'),
        importantFacts: '',
        examRelevance: '',
        tags: Array.from(new Set([...(note?.__placeName ? ['Places in News'] : []), ...(isAlso ? ['Also in News'] : []), ...tags, ...sourceNames])),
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
      // "Also in News" is a list of short notes: no cover photo
      if (note.__alsoInNews || /^also-in-news/i.test(String(art.slug || ''))) return;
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
        art.content = coverImageHtml(cover.url, art.title) + (art.content || '');
        art.content_hi = coverImageHtml(cover.url_hi || cover.url, art.title_hi || art.title) + (art.content_hi || '');
        art.media = [{ type: 'COVER', url: cover.url }];
      } catch (err: any) {
        console.warn(`[AutoNewsAgent] Cover image failed for "${art.title}":`, err.message);
      }
    }));

    // Contextual map (places, international, disasters) or a portrait (personalities), floated beside the first section.
    // One article at a time: Wikimedia Commons refuses bursts of searches.
    for (const art of newArticles) {
      const note = noteById.get(String(art.id).split('-')[2]) || {};
      const person = note.type === 'personality' ? cleanText(String(note.person || '')) : '';
      const place = cleanText(String(note.map || ''));
      let picture: ArticlePicture | null = null;
      try {
        picture = person ? await findPersonPhoto(person) : null;
        if (!picture && note.__placeName) picture = await findPoliticalMap(String(note.__placeName), note.__country ? String(note.__country) : undefined, note.__kind ? String(note.__kind) : undefined);
        if (!picture && place && !/^null$/i.test(place)) picture = await findContextMap(place);
      } catch (err: any) {
        console.warn(`[AutoNewsAgent] Picture for "${art.title}" failed:`, err.message);
      }
      if (!picture) continue;
      art.content = insertPicture(art.content || '', picture);
      art.content_hi = insertPicture(art.content_hi || '', picture);
    }

    // Infographics of the PIB releases an article was written from, after the sections they belong to
    const linksById = new Map<string, string[]>();
    for (const w of written) if (w.status === 'fulfilled') linksById.set(String(w.value.idx), w.value.items.map(i => i.link).filter(isPibPage));
    for (const art of newArticles) {
      const idx = String(art.id).split('-')[2], links = linksById.get(idx) || [], note = noteById.get(idx) || {};
      if (!links.length || note.__alsoInNews || note.__placeName) continue;
      try {
        const pictures = await this.findPibPictures(links, art.title, asNoteBlock(note.en).sections.map(s => s.heading));
        art.content = insertPibPictures(art.content || '', pictures, 'en');
        art.content_hi = insertPibPictures(art.content_hi || '', pictures, 'hi');
      } catch (err: any) {
        console.warn(`[AutoNewsAgent] PIB pictures for "${art.title}" failed:`, err.message);
      }
    }

    const plainArticles = newArticles.filter(a => { const n = noteById.get(String(a.id).split('-')[2]) || {}; return !n.__alsoInNews && !n.__placeName; });

    // No article stays plain text: the ones the writer gave no usable diagram get one here
    const undrawn = plainArticles.filter(a => !hasDiagram(a.content));
    for (let i = 0; i < undrawn.length; i += 3) {
      const group = undrawn.slice(i, i + 3);
      try {
        const made = await writeDiagrams(group.map(a => ({ title: a.title, content: a.content || '' })), (p, n, ms) => this.generateJson(p, n, ms));
        for (const [k, diagrams] of made) {
          const own = group[k].content || '', copy = group[k].content_hi === own;
          group[k].content = insertDiagrams(own, diagrams, 'en');
          group[k].content_hi = copy ? group[k].content : insertDiagrams(group[k].content_hi || '', diagrams, 'hi');
        }
      } catch (err: any) {
        console.warn('[AutoNewsAgent] Diagrams failed:', err?.message || err);
      }
    }

    // The key line and the hard terms of each article, a few articles in one request
    for (let i = 0; i < plainArticles.length; i += 5) {
      const group = plainArticles.slice(i, i + 5);
      try {
        const notes = await writeNotes(group.map(a => ({ title: a.title, content: a.content || '' })), (p, n, ms) => this.generateJson(p, n, ms));
        for (const [k, note] of notes) {
          group[k].content = insertNotes(group[k].content || '', note, 'en');
          group[k].content_hi = insertNotes(group[k].content_hi || '', note, 'hi');
        }
      } catch (err: any) {
        console.warn('[AutoNewsAgent] Key lines and terms failed:', err?.message || err);
      }
    }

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

type SourceGroup = 'PIB' | 'All India Radio' | 'The Hindu' | 'Indian Express' | 'Drishti IAS';

/**
 * Drishti IAS "State PCS" daily pages: Bihar and Uttar Pradesh news for the state specials (they have no
 * Arunachal Pradesh page). A page also lists other states' and national items; only the state's own are taken.
 * Their text is a coaching note, so the writer takes facts from it in its own words (see copiedShare).
 */
const DRISHTI_STATES = [
  { slug: 'bihar', hint: 'Bihar' },
  { slug: 'uttar-pradesh', hint: 'Uttar Pradesh' },
];
/** Text of each Drishti item, by link, read from the day page so the article page need not be fetched */
const drishtiTexts = new Map<string, string>();

interface FeedDef {
  source: string;
  group: SourceGroup;
  url: string;
  limit: number;
  hint?: string;
}

/** Telling an infographic from a photo is easy, so the light models do it and the others keep their quota for writing. */
const PICTURE_MODELS = ['gemini-3.1-flash-lite', 'gemini-3.5-flash-lite', 'gemini-3.5-flash'];

const STORIES_PER_EDITION = 6;
const ARTICLE_MIN_WORDS = 400;
const ARTICLE_MAX_WORDS = 650;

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
  { source: 'Indian Express (North East)', group: 'Indian Express', url: 'https://indianexpress.com/section/north-east-india/feed/', limit: 8, hint: 'North East incl. Arunachal' },
];

/** Besides the main stories: at most one "State Special" story each for Bihar, Uttar Pradesh and Arunachal Pradesh */
const STATE_SPECIALS = ['BIHAR', 'UP', 'ARUNACHAL'];
/** "Also in News": short prelims notes on the day's other headlines */
const ALSO_IN_NEWS_MIN = 4;
const ALSO_IN_NEWS_MAX = 6;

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

/** Text the writer works from: the Drishti item as read from its day page, else the news page. */
async function sourceText(item: RawNewsItem): Promise<string> {
  const stored = drishtiTexts.get(item.link);
  if (stored) return stored;
  if (/news\.google\.com/.test(item.link)) return '';
  return fetchArticleText(item.link).catch(() => '');
}

/**
 * The Bihar or Uttar Pradesh items of one day's Drishti State PCS page (date as YYYY-MM-DD). Each item on the
 * page starts at an anchor, then the state tag, its title linking to the item's own page, "Why in News?" and
 * "Key Points".
 */
async function fetchDrishtiState(date: string): Promise<RawNewsItem[]> {
  const [y, m, d] = date.split('-');
  const pubDate = Date.parse(`${date}T12:00:00+05:30`);
  const pages = await Promise.all(DRISHTI_STATES.map(async state => {
    const html = await fetchText(`https://www.drishtiias.com/statepcs/${d}-${m}-${y}/${state.slug}`, 15000).catch(() => '');
    // a day with no items shows another day's page: keep it only when it is dated the asked day ("dated on 19 Dec 2026")
    const dated = html.match(/State PCS Current Affairs dated on (\d{1,2}) ([A-Za-z]{3})[a-z]* (\d{4})/);
    const month = dated ? 'JanFebMarAprMayJunJulAugSepOctNovDec'.indexOf(dated[2]) / 3 + 1 : 0;
    if (!dated || Number(dated[1]) !== Number(d) || month !== Number(m) || dated[3] !== y) return [];
    const items: RawNewsItem[] = [];
    for (const block of html.split(/<a id="\d+"><\/a>/).slice(1)) {
      const tag = block.match(/drishtiias\.com\/tags\/([a-z-]+)"/)?.[1] || '';
      if (tag !== state.slug) continue;
      const head = block.match(/<h2>\s*<a href="(https:\/\/www\.drishtiias\.com\/state-pcs-current-affairs\/[^"]+)"[^>]*>([\s\S]*?)<\/a>\s*<\/h2>/);
      if (!head) continue;
      const body = block.slice((head.index || 0) + head[0].length).split(/<div class="(?:tags-new|social-share|starRating-end)|<footer|Drishti Learning App/)[0];
      const lines = Array.from(body.matchAll(/<(p|li|h2)[^>]*>([\s\S]*?)<\/\1>/gi)).map(x => cleanText(x[2])).filter(t => t.length > 2);
      const text = lines.join('\n').slice(0, 5000);
      const why = lines.find(t => t.length > 40 && !/^why in news/i.test(t)) || '';
      if (text.length < 200) continue;
      drishtiTexts.set(head[1], text);
      items.push({ source: 'Drishti IAS (State PCS)', sourceGroup: 'Drishti IAS', hint: state.hint, title: cleanText(head[2]), description: why.slice(0, 320), link: head[1], pubDate });
    }
    return items;
  }));
  return pages.flat();
}

/** Writer rule when a source is a coaching site's note rather than a news report */
const OWN_WORDS_RULE = `- A source marked "Drishti IAS" is another coaching institute's note: use only its FACTS (names, numbers, dates, provisions). Do not reuse its sentences, headings, examples or order of points; write everything in your own words and structure.`;
/** Largest share of the note's 8-word runs that may also appear in a coaching site's source text */
const MAX_COPIED_SHARE = 0.05;

/** Share of the note's 8-word runs that also appear word for word in the source (0 to 1). */
export function copiedShare(note: string, source: string): number {
  const words = (s: string) => s.toLowerCase().replace(/[*_]/g, '').match(/[\p{L}\p{N}]+/gu) || [];
  const runs = (w: string[]) => Array.from({ length: Math.max(0, w.length - 7) }, (_, i) => w.slice(i, i + 8).join(' '));
  const mine = runs(words(note));
  if (mine.length === 0) return 0;
  const theirs = new Set(runs(words(source)));
  return mine.filter(r => theirs.has(r)).length / mine.length;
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

interface NotePoint {
  text: string;
  sub: string[];
}

interface NoteBlock {
  /** Opening paragraphs: what happened and why it is in the news */
  intro: string[];
  sections: { heading: string; points: NotePoint[] }[];
  box: { heading: string; points: NotePoint[] } | null;
  conclusion: string[];
}

function toLines(v: any): string[] {
  if (Array.isArray(v)) return v.map(x => cleanText(String(x ?? ''))).filter(Boolean);
  if (typeof v === 'string') return v.split(/\n+|(?<=\.)\s+(?=[A-Zऀ-ॿ])/).map(x => cleanText(x.replace(/^[-•*\d.)\s]+/, ''))).filter(Boolean);
  return [];
}

/** Points may be plain strings or { text, sub: [...] }. */
function toPoints(v: any): NotePoint[] {
  const list = Array.isArray(v) ? v : toLines(v);
  return list
    .map((x: any) => (x && typeof x === 'object'
      ? { text: boldLeadLabel(cleanText(String(x.text ?? x.point ?? ''))), sub: toLines(x.sub ?? x.points).slice(0, 4) }
      : { text: boldLeadLabel(cleanText(String(x ?? ''))), sub: [] }))
    .filter((p: NotePoint) => p.text);
}

function asNoteBlock(v: any): NoteBlock {
  // Older notes used "whyInNews" for the opening lines
  const intro = toLines(v?.intro).length ? toLines(v?.intro) : toLines(v?.whyInNews);
  const boxPoints = toPoints(v?.box?.points);
  const boxHeading = cleanText(String(v?.box?.heading || ''));
  return {
    intro,
    sections: (Array.isArray(v?.sections) ? v.sections : [])
      .map((s: any) => ({ heading: cleanText(String(s?.heading || '')), points: toPoints(s?.points) }))
      .filter((s: { heading: string; points: NotePoint[] }) => s.heading && s.points.length),
    box: boxHeading && boxPoints.length ? { heading: boxHeading, points: boxPoints } : null,
    conclusion: toLines(v?.conclusion),
  };
}

function pointWords(points: NotePoint[]): string[] {
  return points.flatMap(p => [p.text, ...p.sub]);
}

function noteText(n: NoteBlock): string {
  return [
    ...n.intro,
    ...n.sections.flatMap(s => [s.heading, ...pointWords(s.points)]),
    ...(n.box ? [n.box.heading, ...pointWords(n.box.points)] : []),
    ...n.conclusion,
  ].join(' ').trim();
}

function noteWordCount(n: NoteBlock): number {
  const text = noteText(n);
  return text ? text.split(/\s+/).length : 0;
}

/** The writer returns "visuals" (up to two); older replies had a single "visual". */
/** PIB's explainers of the days asked for, as items for the editor. */
async function fetchBackgrounders(wanted: (date: string) => boolean): Promise<RawNewsItem[]> {
  const list = await listBackgrounders().catch((e: any) => { console.warn('[AutoNewsAgent] PIB explainers not read:', e?.message || e); return []; });
  return list.filter(b => wanted(b.date)).slice(0, 5)
    .map(b => ({ source: 'PIB', sourceGroup: 'PIB', hint: 'PIB explainer', title: b.title, description: '', link: b.link, pubDate: Date.parse(`${b.date}T12:00:00+05:30`) }));
}

/** A table taken from a release may be shown when every figure in it, in both languages, stands in the release's own tables. */
function checkTables(note: any, tables: string): void {
  const digits = (s: string): string[] => (s.replace(/[०-९]/g, d => String(d.charCodeAt(0) - 0x966)).replace(/(\d),(?=\d)/g, '$1').match(/\d+(?:\.\d+)?/g) || []);
  const known = new Set(digits(tables));
  for (const v of noteVisuals(note)) {
    v.__checked = !!tables && String(v.type).toLowerCase() === 'comparison' && [renderVisualHtml(v, 'en'), renderVisualHtml(v, 'hi')].every(h => h && digits(h.replace(/<[^>]+>/g, ' ')).every(n => known.has(n)));
  }
}

function noteVisuals(note: any): any[] {
  const list = Array.isArray(note?.visuals) ? note.visuals : note?.visual ? [note.visual] : [];
  return list.filter((v: any) => v && typeof v === 'object').slice(0, 2);
}

interface PlaceBrief {
  /** Wikipedia article title of the place */
  name: string;
  kind: string;
  /** Plain text from Wikipedia: the only source for facts about the place */
  reference: string;
}

function isPlaceArticle(a: { title?: string; tags?: string[] }): boolean {
  return /^place in news\b/i.test(String(a?.title || '')) || (Array.isArray(a?.tags) && a.tags.includes('Places in News'));
}

function isAlsoInNewsArticle(a: { title?: string; tags?: string[] }): boolean {
  return /^also in news\b/i.test(String(a?.title || '')) || (Array.isArray(a?.tags) && a.tags.includes('Also in News'));
}

/** Extra writer rules for a "Place in News" note. */
function placeRules(place: PlaceBrief): string {
  const water = /sea|gulf|strait|river|lake|ocean|bay|channel/i.test(place.kind);
  const protectedArea = /protected|park|reserve|wetland|sanctuary/i.test(place.kind);
  const sections = protectedArea
    ? '"About <Name>" (location and state, area, rivers or hills inside it, when it was notified) → "Flora and Fauna" → "Significance" or "Threats"'
    : water
      ? '"About <Name>" (location, the countries or states around it, connects what to what, length or area) → "Geographical Features" (origin and mouth or depth, tributaries or islands, climate) → "Strategic / Economic Significance"'
      : '"Political Features" (location, capital, bordering countries and water bodies, coastline) → "Geographical Features" (major landforms and highest point, major rivers and lakes, climate, natural resources)';
  return `
THIS IS A "PLACE IN NEWS" NOTE about ${place.name} (${place.kind}).
- "type": "place", "kind": "place", "map": "${place.name}". "title": "Place in News: ${place.name}"; "title_hi": "चर्चित स्थान: <Hindi name>".
- The intro says why the place is in the news today (from the news sources); if there is no news source, say what event brought it into focus only if the REFERENCE says so.
- Sections: ${sections}. Add "Significance for India" or "India–${place.name} Relations" only when the news or the REFERENCE supports it. No "Way Forward" section.
- The conclusion sums up why the place matters (strategic, economic or ecological), not the event itself.
- "E.g." examples are not needed in a place note.
- Every fact about the place (capital, neighbours, rivers, heights, areas, dates) must come from the REFERENCE text. Do not add any fact that is not in it or in the news. Write in your own words; never copy sentences from the REFERENCE.
- Directions and neighbours must be exactly as the REFERENCE gives them. When unsure, leave the point out.
- A political map is added by the site; do not describe an image.`;
}

/**
 * Intro and the geography-related sections of the place's English Wikipedia article (plain text),
 * or null when there is no such article. Used only as the fact base; notes are written in our own words.
 */
async function wikipediaFacts(title: string): Promise<{ title: string; url: string; text: string } | null> {
  try {
    const api = `https://en.wikipedia.org/w/api.php?action=query&prop=extracts|info&inprop=url&explaintext=1&redirects=1&format=json&titles=${encodeURIComponent(title)}`;
    // Wikimedia refuses browser-like User-Agents from servers (429); it asks bots to name themselves
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 12000);
    const res = await fetch(api, { headers: { 'User-Agent': 'FinalAttemptNewsBot/1.0 (education site; current affairs notes)' }, signal: ctrl.signal }).finally(() => clearTimeout(timer));
    if (!res.ok) return null;
    const data: any = await res.json();
    const page: any = Object.values(data?.query?.pages || {})[0];
    const text = String(page?.extract || '');
    if (!page || page.missing !== undefined || text.length < 400) return null;
    if (/may refer to:|may also refer to/i.test(text.slice(0, 300))) return null; // disambiguation page
    const parts = text.split(/\n(?==+ [^=\n]+ =+\n)/);
    const intro = parts[0].slice(0, 2500);
    const wanted = /geograph|climate|physical|topograph|hydrolog|river|relief|landform|flora|fauna|biodiversit|administrative|government and politics|politics|economy|demograph|location|course|basin/i;
    const sections = parts.slice(1)
      .filter(sec => wanted.test(sec.split('\n')[0]) && !/see also|references|external links|further reading|notes/i.test(sec.split('\n')[0]))
      .map(sec => sec.slice(0, 1800));
    let out = intro;
    for (const sec of sections) {
      if (out.length + sec.length > 8000) break;
      out += '\n' + sec;
    }
    return { title: String(page.title || title), url: String(page.fullurl || `https://en.wikipedia.org/wiki/${encodeURIComponent(title)}`), text: out };
  } catch {
    return null;
  }
}

/** A diagram is dropped when its numbers or years are not in the note; tell the writer so it puts them in the points. */
function visualProblems(note: any, block: NoteBlock): string[] {
  const text = noteText(block);
  return noteVisuals(note)
    .filter(v => {
      const html = renderVisualHtml(v, 'en');
      return html && v.__checked !== true && !yearsAreInNote(html, text);
    })
    .map(v => `the numbers or years in the "${String(v.type)}" diagram are not written in the points; put each of them in the relevant point`);
}

/** Map or portrait, floated beside the first section heading (or after the intro when there is none). */
function insertPicture(html: string, pic: ArticlePicture): string {
  // No caption and no credit line: the map and photo finders return public-domain files only, which need no credit.
  // A CC BY / BY-SA file would have to be credited, so it is never put in an article.
  if (!/public domain|\bcc0\b|\bpd\b/i.test(pic.credit)) return html;
  // a map is shown full width (its names must be readable); a portrait floats beside the text
  const isMap = /^(political )?map:/i.test(pic.alt);
  const figure = `<figure class="fa-pic${isMap ? ' fa-map' : ''}"><img src="${escapeHtml(pic.url)}" alt="${escapeHtml(pic.alt)}" loading="lazy" /></figure>`;
  const at = html.indexOf('<h2 class="fa-h">');
  return at >= 0 ? html.slice(0, at) + figure + html.slice(at) : html + figure;
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/** Escape, then allow **bold** written by the model. */
export function inline(s: string): string {
  return escapeHtml(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
}

/** HTML of one language of a writer reply (used by the draft generator; exported for previews and tests). */
export function renderAutoNoteHtml(note: any, lang: 'en' | 'hi', sources: { name: string; url: string }[] = [], picture?: ArticlePicture | null): string {
  const html = renderNoteHtml(asNoteBlock(note?.[lang]), lang, sources, noteVisuals(note));
  return picture ? insertPicture(html, picture) : html;
}

const HEADINGS = {
  en: { why: 'Why in News?', source: 'Source' },
  hi: { why: 'चर्चा में क्यों?', source: 'स्रोत' },
};

function renderNoteHtml(note: NoteBlock, lang: 'en' | 'hi', sources: { name: string; url: string }[], visuals: any[] = []): string {
  const h = HEADINGS[lang];
  const list = (points: NotePoint[]) =>
    `<ul>${points.map(p => `<li>${inline(p.text)}${p.sub.length ? `<ul>${p.sub.map(x => `<li>${inline(x)}</li>`).join('')}</ul>` : ''}</li>`).join('')}</ul>`;
  const section = (title: string, points: NotePoint[]) =>
    points.length ? `<h2 class="fa-h">${escapeHtml(title)}</h2>${list(points)}` : '';

  // "Why in News?" right under the title, then the news peg (the map or photo goes beside the first section below it)
  const parts: string[] = note.intro.length ? [`<h2 class="fa-h fa-why">${h.why}</h2>`, ...note.intro.map(p => `<p>${inline(p)}</p>`)] : [];

  // Figures after the sections they explain; at most one per section, years and numbers must be in the note
  const text = noteText(note);
  const figures = new Map<number, string>();
  for (const v of visuals) {
    const html = renderVisualHtml(v, lang);
    const at = visualSectionIndex(v, note.sections.length);
    if (html && !figures.has(at) && (v.__checked === true || yearsAreInNote(html, text))) figures.set(at, html);
  }
  note.sections.forEach((s, i) => {
    const figure = figures.get(i) || '';
    // Narrow figures float beside the section, so they go before its bullets; wide ones go after it
    const floats = figure.includes('fa-fig-side') && i > 0; // the first section already has the map or photo beside it
    const shown = figure && i === 0 ? figure.replace(' fa-fig-side', '') : figure;
    if (floats) parts.push(shown);
    parts.push(section(s.heading, s.points));
    if (shown && !floats) parts.push(shown);
  });
  if (note.conclusion.length) parts.push(note.conclusion.map(p => `<p class="fa-conclusion">${inline(p)}</p>`).join(''));
  if (note.box) parts.push(`<aside class="fa-box"><h3>${escapeHtml(note.box.heading)}</h3>${list(note.box.points)}</aside>`);
  if (sources.length) {
    const links = sources
      .map(s => `<a href="${escapeHtml(s.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(s.name)}</a>`)
      .join(', ');
    parts.push(`<p class="fa-source"><i>${h.source}: ${links}</i></p>`);
  }
  return parts.filter(Boolean).join('');
}

export const autoNewsAgent = new AutoNewsAgent();

/**
 * Best-effort repair of almost-valid JSON from an AI model: raw line breaks / tabs
 * inside strings, unescaped quotes inside text, trailing commas, a missing comma
 * between two items, and strings or brackets left open when the reply was cut off.
 */
export function repairJson(input: string): string {
  let out = '';
  let inStr = false;
  let esc = false;
  const stack: string[] = [];
  let lastSig = ''; // last non-space character written outside strings
  const s = input;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (inStr) {
      if (esc) { out += ch; esc = false; continue; }
      if (ch === '\\') { out += ch; esc = true; continue; }
      if (ch === '"') {
        // A real closing quote is followed by , : } ] (or a line break and the next key)
        let k = i + 1;
        while (k < s.length && /[ \t]/.test(s[k])) k++;
        const next = s[k];
        if (next !== undefined && !',:}]\r\n'.includes(next)) {
          out += '\\"';
          continue;
        }
        inStr = false; out += ch; lastSig = '"'; continue;
      }
      if (ch === '\n') { out += '\\n'; continue; }
      if (ch === '\r') continue;
      if (ch === '\t') { out += '\\t'; continue; }
      out += ch;
      continue;
    }
    if (/\s/.test(ch)) { out += ch; continue; }
    // Missing comma: a value ended and the next value / key starts straight away
    const startsValue = ch === '"' || ch === '{' || ch === '[' || /[-0-9tfn]/.test(ch);
    const prevEndsValue = lastSig === '"' || lastSig === '}' || lastSig === ']' || /[0-9el]/.test(lastSig);
    if (startsValue && prevEndsValue && stack.length) out = out.replace(/\s*$/, '') + ',';
    if (ch === '"') { inStr = true; out += ch; lastSig = '"'; continue; }
    if (ch === '{' || ch === '[') { stack.push(ch === '{' ? '}' : ']'); out += ch; lastSig = ch; continue; }
    if (ch === '}' || ch === ']') {
      out = out.replace(/,\s*$/, ''); // trailing comma
      if (stack.length && stack[stack.length - 1] === ch) stack.pop();
      out += ch; lastSig = ch; continue;
    }
    out += ch;
    lastSig = ch;
  }
  // Reply cut off: close the open string, drop a dangling comma / key, close brackets
  if (inStr) { if (esc) out = out.slice(0, -1); out += '"'; }
  out = out.replace(/,\s*$/, '').replace(/,\s*"[^"]*"\s*$/, '').replace(/:\s*$/, ': null');
  while (stack.length) out += stack.pop();
  return out;
}
