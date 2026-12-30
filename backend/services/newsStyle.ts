/**
 * House style for auto-drafted "News Today" notes, modelled on how the leading coaching
 * current-affairs pages are written (studied across a year of their daily articles):
 * a one-line news peg, standard headings for each kind of news, explained points that start
 * with a bold label, concrete numbers and examples, static links, and a closing line.
 *
 * NEWS_STYLE_GUIDE goes into the writer prompt; styleProblems() checks a reply against it
 * so a weak reply can be sent back once with the exact faults listed.
 */

/** Headings that fit each kind of news. The writer picks the kind and adapts the headings to the topic. */
const KIND_TEMPLATES = `- report / index / survey: "Key Findings of the Report" (numbers, ranks, India's position) → "Drivers of …" → "Concerns and Challenges" → "Recommendations" or "Way Forward". Name the report and the body that released it in the intro.
- scheme / mission / programme: "About <Scheme>" with labelled facts in this order: Launched (year), Ministry or Implemented by, Objective, Beneficiaries or Coverage, Key Features, Funding where known → "Achievements" or "Significance" → "Concerns and Challenges" → "Way Forward".
- bill / act / rules / policy: "Need for the <Bill>" → "Key Provisions" → "Concerns and Challenges" → "Way Forward".
- court judgment: "Key Observations of the Court" → "Constitutional / Legal Provisions" (articles, sections, earlier landmark cases with year) → "Significance" → "Concerns" where relevant.
- bilateral visit / agreement / summit: "Key Outcomes" (agreements, MoUs) → "Significance of India–<Country> Relations" (Trade & Investment, Energy, Defence & Security, Connectivity, Diaspora) → "Concerns and Challenges" → "Way Ahead".
- international event affecting India: "About <Issue>" → "Implications for India" → "Concerns and Challenges" → "Way Ahead for India".
- science / technology / defence platform: "About <Technology>" (what it is, how it works, developed by) → "Significance" or "Applications" → "Concerns and Challenges" → "Way Ahead".
- environment / species / disaster: "About <Subject>" (definition, causes or features, location, protection status) → "Impacts" → "Measures Taken" → "Concerns and Challenges" → "Way Forward".
- institution / constitutional or statutory body: "About <Body>" (Mandate, Constitutional/legal basis, Composition, Functions) → "Issues" → "Reforms Suggested".
- economy data (GDP, inflation, trade, budget items): "Key Highlights" (numbers with comparison to last year) → "Reasons" or "Drivers" → "Concerns and Challenges" → "Way Forward".
- place in news: "Political Features" (location, capital, bordering countries, coastline) → "Geographical Features" (relief, rivers, climate, resources).
- personality in news: "About <Name> (birth–death years)" → "Key Contributions" → a final point "**Values:** …".`;

export const NEWS_STYLE_GUIDE = `HOW THE NOTE MUST READ (follow exactly; this is what aspirants are used to from the best daily current-affairs pages):

1. Intro (the news peg, shown under a "Why in News?" heading that the site adds itself): 1–2 sentences, 20–45 words, written as plain news. Who did what, where, and why it matters, with the **name of the report / scheme / body / law in bold**. Do not write the "Why in News" label yourself, and no background yet.
   - You may add ONE context point after it (e.g. "This is in line with India's commitments under the **Kigali Amendment**.").

2. Sections: pick the kind of news and use its headings (adapt the words to the topic; 2–4 sections, then the challenges and a Way Forward / Way Ahead section when the news has any):
${KIND_TEMPLATES}
   - "Concerns and Challenges" and "Way Forward" always come as a pair. A note with a "Way Forward" / "Way Ahead" / "Recommendations" section MUST have a section headed "Concerns and Challenges" (Hindi: "चिंताएँ एवं चुनौतियाँ") just before it, with 3–5 explained points on what makes the issue hard: gaps in funding, staff, law, data, technology, federal coordination, equity, environment, geopolitics, as they apply to THIS topic. Each Way Forward point then answers one of those challenges. If the news has no real challenge, leave out both.
   - A heading may be a question when it introduces a concept, e.g. "What is the BMI Pool?".

3. Points (the heart of the note):
   - 3–6 points per section, each 15–40 words. A point EXPLAINS, it does not just name: say what the thing is or does, and how or why it matters, in plain words a first-time reader understands.
     Bad (overview only): "**Non-Violation Complaints:** The agreement has provisions for non-violation complaints."
     Good (explained): "**Non-Violation Complaints:** Either side can complain even when **no rule is broken**, if a new measure of the other (e.g. a subsidy) **cancels the tariff benefit** it was promised."
   - Short phrases without a verb are fine only for plain facts in an "About …" list ("**Ministry:** Department of Financial Services, Ministry of Finance").
   - Start almost every point with a bold label of 1–4 words and a colon: "**Ageing:** About 26% of dams are more than 50 years old." The label names the category (Objective, Coverage, Ageing, Trade & Investment, Tariff Asymmetry …), not a full sentence.
   - The first point of an "About …" section is a plain one-sentence definition without a label: "Undersea cables are **fibre-optic lines** laid on the ocean floor that carry **95–99% of international data traffic**."
   - Inside the points put the key terms, numbers, ranks, years, places, Articles and Acts in **bold** (1–3 bold phrases per point). Do not bold whole sentences.
   - Every key number in the source (amounts, %, counts, ranks, years) belongs in the points first; a diagram only repeats numbers that the points already give.
   - Name what you cite: the Act with its year, the Article, the case name with year ("**Khudiram Das v. State of West Bengal (1975)**"). If you cannot name it, leave the claim out instead of writing "as held by Supreme Court rulings".
   - Prefer specific facts to adjectives: numbers with units and comparisons ("**3rd largest** dam network after the USA and China", "rose from 130 to **87 per lakh live births**"), ranks, names of schemes, Acts with year, Articles of the Constitution, earlier landmark cases with year.
   - Give concrete examples with "E.g." — either at the end of a point or as a sub-point: "**Glacial lake outbursts:** E.g., Chungthang Dam (Sikkim) was washed away in 2023."
   - Sub-points (in "sub", 1–3) break down data, give the example or define a term. Do not use sub-points just to continue a sentence.
   - Spell out every abbreviation the first time: "National Financial Reporting Authority (**NFRA**)". Every technical term, mechanism or clause that the news mentions (e.g. Rapid Reaction Mechanism, safeguard duty, rules of origin, non-tariff barriers) is explained the first time in one clause or a sub-point: what it is and how it works. Never just name it: "super cruise (sustained **supersonic flight above Mach 1** without afterburners)".
   - Pack minor items into one last point: "**Others:** skill gaps, concentration in metro cities, etc."
   - Tone: neutral, factual, exam-ready. No "In this article", no rhetorical questions, no praise words (historic, landmark, game-changer) unless quoting, no opinions of your own.

4. Static links: connect the news to the syllabus inside the points (constitutional provisions, statutory bodies, related schemes, international conventions, geography). This is what turns news into an exam note.

5. Conclusion: ALWAYS end with a 1–2 sentence closing paragraph (25–45 words) that sums up what the development means and what is needed next, e.g. "**Robust compliance, energy-efficient R&D and Tier-2 expansion** can ensure secure and balanced growth of India's data-centre ecosystem." It has no heading and does not repeat the intro.

6. Box: a side box of related static content the reader should revise with this news, e.g. "About <the main body, grouping, treaty or scheme in the news>", "Initiatives Taken by India", "Key Supreme Court Judgments", "Other Key Findings of the Report" (heading + 4–7 labelled points). Use null only when nothing useful fits.
   - An "About <X>" box is a complete profile, the way a coaching note introduces it, not a few headline numbers. In this order, as far as they apply:
     a plain definition (what X is) → **Origin / Established** (year, founding treaty or Act, e.g. "Maastricht Treaty, **1993**") → **Headquarters** → **Members / Composition** (how many, India's status) → **Key Organs or Functions** → **Significance or key facts** (numbers) → **India and X** (India's link, e.g. trade figure, partnership, agreement).
     E.g. for the European Union: what it is (economic and political union of **27** European countries) → origin (European Coal and Steel Community **1951**, EU formed by the **Maastricht Treaty, 1993**) → headquarters (**Brussels**) → key organs (European Commission, Parliament, Council) → euro used by 20 members → India–EU strategic partnership since **2004** and trade figure.
   - Use only well-established static facts here; leave a line out rather than guess a number.

7. Hindi ("hi"): the same structure, points and bold labels, written in natural exam Hindi (Devanagari) as good Hindi-medium coaching notes are, e.g. "**उद्देश्य:** …", "**उदाहरण:** …". Keep scheme/Act names and abbreviations as commonly written (e.g. "राष्ट्रीय सुरक्षा अधिनियम (NSA)").`;

const WAY_FORWARD = /way\s*(forward|ahead)|road\s*ahead|recommendation|आगे की (राह|दिशा)|आगे का (रास्ता|मार्ग)|सिफ़?ारिश|सुझाव/i;
const CHALLENGES = /challenge|concern|criticism|limitation|\bissues?\b|obstacle|hurdle|चुनौती|चुनौतिय|चिंता|आलोचना|समस्या|सीमाएँ|सीमाएं/i;

/** Letters of other scripts (Arabic, Chinese, Bengali, Tamil, Cyrillic and others) that the AI sometimes slips into Hindi. */
export const STRAY_SCRIPT = /[\u0400-\u04FF\u0590-\u06FF\u0980-\u0E7F\u3001-\u30FF\u3400-\u9FFF\uAC00-\uD7AF\uFB50-\uFDFF\uFE70-\uFEFC]/;

/** A foreign letter shown on purpose in brackets, such as the shape of a river bend: "(几)". */
export const BRACKETED_SCRIPT = new RegExp(`\\s*\\((?:${STRAY_SCRIPT.source}|\\s)+\\)`, 'g');

export const CHALLENGES_HEADING = { en: 'Concerns and Challenges', hi: 'चिंताएँ एवं चुनौतियाँ' };

/** Where the challenges section is missing: the position of the Way Forward it belongs before, or -1. */
export function missingChallengesAt(headings: string[]): number {
  return headings.some(h => CHALLENGES.test(h)) ? -1 : headings.findIndex(h => WAY_FORWARD.test(h));
}

interface StylePoint { text: string; sub: string[] }
interface StyleNote {
  intro: string[];
  sections: { heading: string; points: StylePoint[] }[];
  conclusion: string[];
  box?: { heading: string; points: StylePoint[] } | null;
}

const LABEL = /^\*\*[^*]{1,60}:\*\*|^\*\*[^*]{1,60}\*\*\s*:/;

/** "Ageing: About 26% …" → "**Ageing:** About 26% …" when the model forgot the bold. */
export function boldLeadLabel(text: string): string {
  if (LABEL.test(text)) return text.replace(/^\*\*([^*]{1,60})\*\*\s*:/, '**$1:**');
  const m = text.match(/^([^:*.]{2,40}):\s+(.+)$/);
  if (m && m[1].trim().split(/\s+/).length <= 5) return `**${m[1].trim()}:** ${m[2]}`;
  return text;
}

function sectionOf(n: StyleNote, p: StylePoint): string {
  return n.sections.find(s => s.points.includes(p))?.heading || '';
}

/** Faults that make a note read unlike the house style, in words the writer model can act on. */
export function styleProblems(n: StyleNote, wordCount: number, minWords: number, maxWords: number = minWords + 150, opts: { requireExample?: boolean; requireExplained?: boolean } = {}): string[] {
  const problems: string[] = [];
  if (wordCount < minWords - 50) problems.push(`it was only ${wordCount} words; write the full length`);
  if (wordCount > maxWords + 100) problems.push(`it was ${wordCount} words; keep it within ${maxWords} words by cutting repetition`);
  if (!n.intro.length) problems.push('the intro (news peg) is missing');
  if (n.sections.length < 2) problems.push('it needs at least 2 sections with proper headings');
  const points = n.sections.flatMap(s => s.points);
  const labelled = points.filter(p => LABEL.test(p.text)).length;
  const avgWords = points.length ? points.reduce((t, p) => t + p.text.split(/\s+/).length, 0) / points.length : 0;
  if (avgWords > 45) problems.push(`points average ${Math.round(avgWords)} words; keep each point to 15–40 words`);
  // label + a few words, e.g. "**Role:** customs union", is an overview, not an explanation
  const thin = points.filter(p => !/^about\b/i.test(sectionOf(n, p)) && p.text.replace(/\*\*[^*]+:\*\*/, '').trim().split(/\s+/).length < 12).length;
  if (opts.requireExplained !== false && points.length && thin / points.length > 0.3) problems.push(`${thin} points are only a label and a few words; explain each one (what it is, how or why it matters) in 15–40 words`);
  if (n.box && /^(about|के बारे में)|के बारे में/i.test(n.box.heading.trim())) {
    const boxText = n.box.points.map(p => [p.text, ...p.sub].join(' ')).join(' ');
    if (n.box.points.length < 4 || !/\b(1[5-9]|20)\d{2}\b/.test(boxText)) {
      problems.push(`the "${n.box.heading}" box is only an overview; make it a full profile with 4–7 points: what it is, when and how it was formed (year, treaty or Act), headquarters, members, key functions, and India's link`);
    }
  }
  if (points.length && labelled / points.length < 0.6) problems.push(`only ${labelled} of ${points.length} points start with a bold label like "**Objective:** …"`);
  const bolded = points.filter(p => (p.text.match(/\*\*/g) || []).length >= 4 || (!LABEL.test(p.text) && /\*\*/.test(p.text))).length;
  if (points.length && bolded / points.length < 0.3) problems.push('too few key terms and numbers are in bold inside the points');
  const pointText = points.flatMap(p => [p.text, ...p.sub]).join(' ');
  if (!/\d/.test(pointText)) problems.push('it has no numbers, years or data from the source');
  if (opts.requireExample !== false && !/\b(e\.g\.|for example|उदाहरण|जैसे)/i.test(pointText)) problems.push('add at least one concrete "E.g." example in a point or sub-point');
  if (!n.conclusion.length) problems.push('the closing conclusion paragraph is missing');
  return problems;
}
