/**
 * House style for auto-drafted "News Today" notes, modelled on how the leading coaching
 * current-affairs pages are written (studied across a year of their daily articles):
 * a one-line news peg, standard headings for each kind of news, short points that start
 * with a bold label, concrete numbers and examples, static links, and a closing line.
 *
 * NEWS_STYLE_GUIDE goes into the writer prompt; styleProblems() checks a reply against it
 * so a weak reply can be sent back once with the exact faults listed.
 */

/** Headings that fit each kind of news. The writer picks the kind and adapts the headings to the topic. */
const KIND_TEMPLATES = `- report / index / survey: "Key Findings of the Report" (numbers, ranks, India's position) → "Key Concerns" or "Drivers of …" → "Recommendations" or "Way Forward". Name the report and the body that released it in the intro.
- scheme / mission / programme: "About <Scheme>" with labelled facts in this order: Launched (year), Ministry or Implemented by, Objective, Beneficiaries or Coverage, Key Features, Funding where known → "Achievements" or "Significance" → "Challenges" → "Way Forward".
- bill / act / rules / policy: "Need for the <Bill>" → "Key Provisions" → "Concerns" or "Criticism" → "Way Forward".
- court judgment: "Key Observations of the Court" → "Constitutional / Legal Provisions" (articles, sections, earlier landmark cases with year) → "Significance" → "Concerns" where relevant.
- bilateral visit / agreement / summit: "Key Outcomes" (agreements, MoUs) → "Significance of India–<Country> Relations" (Trade & Investment, Energy, Defence & Security, Connectivity, Diaspora) → "Challenges" → "Way Ahead".
- international event affecting India: "About <Issue>" → "Implications for India" → "Way Ahead for India".
- science / technology / defence platform: "About <Technology>" (what it is, how it works, developed by) → "Significance" or "Applications" → "Challenges" → "Way Ahead".
- environment / species / disaster: "About <Subject>" (definition, causes or features, location, protection status) → "Impacts" → "Measures Taken" → "Way Forward".
- institution / constitutional or statutory body: "About <Body>" (Mandate, Constitutional/legal basis, Composition, Functions) → "Issues" → "Reforms Suggested".
- economy data (GDP, inflation, trade, budget items): "Key Highlights" (numbers with comparison to last year) → "Reasons" or "Drivers" → "Concerns" → "Way Forward".
- place in news: "Political Features" (location, capital, bordering countries, coastline) → "Geographical Features" (relief, rivers, climate, resources).
- personality in news: "About <Name> (birth–death years)" → "Key Contributions" → a final point "**Values:** …".`;

export const NEWS_STYLE_GUIDE = `HOW THE NOTE MUST READ (follow exactly; this is what aspirants are used to from the best daily current-affairs pages):

1. Intro (the news peg, shown under a "Why in News?" heading that the site adds itself): 1–2 sentences, 20–45 words, written as plain news. Who did what, where, and why it matters, with the **name of the report / scheme / body / law in bold**. Do not write the "Why in News" label yourself, and no background yet.
   - You may add ONE context point after it (e.g. "This is in line with India's commitments under the **Kigali Amendment**.").

2. Sections: pick the kind of news and use its headings (adapt the words to the topic; 2–4 sections, then a Way Forward / Way Ahead section when the news has challenges or recommendations):
${KIND_TEMPLATES}
   - A heading may be a question when it introduces a concept, e.g. "What is the BMI Pool?".

3. Points (the heart of the note):
   - 3–6 points per section, each 10–30 words, crisp and factual. Short phrases without a verb are fine for facts ("**Ministry:** Department of Financial Services, Ministry of Finance").
   - Start almost every point with a bold label of 1–4 words and a colon: "**Ageing:** About 26% of dams are more than 50 years old." The label names the category (Objective, Coverage, Ageing, Trade & Investment, Tariff Asymmetry …), not a full sentence.
   - The first point of an "About …" section is a plain one-sentence definition without a label: "Undersea cables are **fibre-optic lines** laid on the ocean floor that carry **95–99% of international data traffic**."
   - Inside the points put the key terms, numbers, ranks, years, places, Articles and Acts in **bold** (1–3 bold phrases per point). Do not bold whole sentences.
   - Every key number in the source (amounts, %, counts, ranks, years) belongs in the points first; a diagram only repeats numbers that the points already give.
   - Name what you cite: the Act with its year, the Article, the case name with year ("**Khudiram Das v. State of West Bengal (1975)**"). If you cannot name it, leave the claim out instead of writing "as held by Supreme Court rulings".
   - Prefer specific facts to adjectives: numbers with units and comparisons ("**3rd largest** dam network after the USA and China", "rose from 130 to **87 per lakh live births**"), ranks, names of schemes, Acts with year, Articles of the Constitution, earlier landmark cases with year.
   - Give concrete examples with "E.g." — either at the end of a point or as a sub-point: "**Glacial lake outbursts:** E.g., Chungthang Dam (Sikkim) was washed away in 2023."
   - Sub-points (in "sub", 1–3) break down data, give the example or define a term. Do not use sub-points just to continue a sentence.
   - Spell out every abbreviation the first time: "National Financial Reporting Authority (**NFRA**)". Explain a technical term in brackets or in one short clause: "super cruise (sustained **supersonic flight above Mach 1** without afterburners)".
   - Pack minor items into one last point: "**Others:** skill gaps, concentration in metro cities, etc."
   - Tone: neutral, factual, exam-ready. No "In this article", no rhetorical questions, no praise words (historic, landmark, game-changer) unless quoting, no opinions of your own.

4. Static links: connect the news to the syllabus inside the points (constitutional provisions, statutory bodies, related schemes, international conventions, geography). This is what turns news into an exam note.

5. Conclusion: ALWAYS end with a 1–2 sentence closing paragraph (25–45 words) that sums up what the development means and what is needed next, e.g. "**Robust compliance, energy-efficient R&D and Tier-2 expansion** can ensure secure and balanced growth of India's data-centre ecosystem." It has no heading and does not repeat the intro.

6. Box: a side box of related static content the reader should revise with this news, e.g. "Initiatives Taken by India", "About <related body / treaty>", "Key Supreme Court Judgments", "Other Key Findings of the Report" (heading + 3–5 labelled points). Use null only when nothing useful fits.

7. Hindi ("hi"): the same structure, points and bold labels, written in natural exam Hindi (Devanagari) as good Hindi-medium coaching notes are, e.g. "**उद्देश्य:** …", "**उदाहरण:** …". Keep scheme/Act names and abbreviations as commonly written (e.g. "राष्ट्रीय सुरक्षा अधिनियम (NSA)").`;

interface StylePoint { text: string; sub: string[] }
interface StyleNote {
  intro: string[];
  sections: { heading: string; points: StylePoint[] }[];
  conclusion: string[];
}

const LABEL = /^\*\*[^*]{1,60}:\*\*|^\*\*[^*]{1,60}\*\*\s*:/;

/** "Ageing: About 26% …" → "**Ageing:** About 26% …" when the model forgot the bold. */
export function boldLeadLabel(text: string): string {
  if (LABEL.test(text)) return text.replace(/^\*\*([^*]{1,60})\*\*\s*:/, '**$1:**');
  const m = text.match(/^([^:*.]{2,40}):\s+(.+)$/);
  if (m && m[1].trim().split(/\s+/).length <= 5) return `**${m[1].trim()}:** ${m[2]}`;
  return text;
}

/** Faults that make a note read unlike the house style, in words the writer model can act on. */
export function styleProblems(n: StyleNote, wordCount: number, minWords: number, maxWords: number = minWords + 150, opts: { requireExample?: boolean } = {}): string[] {
  const problems: string[] = [];
  if (wordCount < minWords - 50) problems.push(`it was only ${wordCount} words; write the full length`);
  if (wordCount > maxWords + 100) problems.push(`it was ${wordCount} words; keep it within ${maxWords} words by cutting repetition`);
  if (!n.intro.length) problems.push('the intro (news peg) is missing');
  if (n.sections.length < 2) problems.push('it needs at least 2 sections with proper headings');
  const points = n.sections.flatMap(s => s.points);
  const labelled = points.filter(p => LABEL.test(p.text)).length;
  const avgWords = points.length ? points.reduce((t, p) => t + p.text.split(/\s+/).length, 0) / points.length : 0;
  if (avgWords > 30) problems.push(`points average ${Math.round(avgWords)} words; keep each point to 10–30 words, as a crisp fact`);
  if (points.length && labelled / points.length < 0.6) problems.push(`only ${labelled} of ${points.length} points start with a bold label like "**Objective:** …"`);
  const bolded = points.filter(p => (p.text.match(/\*\*/g) || []).length >= 4 || (!LABEL.test(p.text) && /\*\*/.test(p.text))).length;
  if (points.length && bolded / points.length < 0.3) problems.push('too few key terms and numbers are in bold inside the points');
  const pointText = points.flatMap(p => [p.text, ...p.sub]).join(' ');
  if (!/\d/.test(pointText)) problems.push('it has no numbers, years or data from the source');
  if (opts.requireExample !== false && !/\b(e\.g\.|for example|उदाहरण|जैसे)/i.test(pointText)) problems.push('add at least one concrete "E.g." example in a point or sub-point');
  if (!n.conclusion.length) problems.push('the closing conclusion paragraph is missing');
  return problems;
}
