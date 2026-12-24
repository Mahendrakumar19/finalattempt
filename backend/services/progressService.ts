// Student progress: study streak, weekly leaderboard, study planner and subject tagging of test questions.
import { mysqlPool } from '../db';

// ── Dates (all in India time) ────────────────────────────────────────────────

export function istDate(d: Date | string | number): string {
  return new Date(d).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' }); // YYYY-MM-DD
}

export function addDays(ymd: string, n: number): string {
  const [y, m, d] = ymd.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return t.toISOString().slice(0, 10);
}

function daysBetween(a: string, b: string): number {
  const [y1, m1, d1] = a.split('-').map(Number);
  const [y2, m2, d2] = b.split('-').map(Number);
  return Math.round((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / 86400000);
}

/** Monday 00:00 India time of the current week, as a JS Date (UTC instant). */
export function istWeekStart(now = new Date()): Date {
  const today = istDate(now);
  const [y, m, d] = today.split('-').map(Number);
  const weekday = new Date(Date.UTC(y, m - 1, d)).getUTCDay(); // 0 = Sunday
  const monday = addDays(today, -((weekday + 6) % 7));
  return new Date(`${monday}T00:00:00+05:30`);
}

// ── Tables ───────────────────────────────────────────────────────────────────

let tablesReady: Promise<void> | null = null;
export function ensureProgressTables(): Promise<void> {
  if (!mysqlPool) return Promise.resolve();
  if (!tablesReady) {
    tablesReady = (async () => {
      await mysqlPool!.query(`
        CREATE TABLE IF NOT EXISTS study_plans (
          userId      VARCHAR(255) PRIMARY KEY,
          exam        VARCHAR(40)  NOT NULL,
          examDate    DATE         NOT NULL,
          startDate   DATE         NOT NULL,
          hoursPerDay TINYINT      NOT NULL DEFAULT 3,
          createdAt   TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
          updatedAt   TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
        )
      `);
      await mysqlPool!.query(`
        CREATE TABLE IF NOT EXISTS study_plan_done (
          userId  VARCHAR(255) NOT NULL,
          taskId  VARCHAR(40)  NOT NULL,
          doneOn  DATE         NOT NULL,
          doneAt  TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
          PRIMARY KEY (userId, taskId),
          INDEX idx_plan_done_user_day (userId, doneOn)
        )
      `);
    })().catch(err => {
      tablesReady = null;
      throw err;
    });
  }
  return tablesReady;
}

// ── Streak ───────────────────────────────────────────────────────────────────

/** A day counts when the student finished a test / daily quiz, or ticked a planner task. */
export async function getStreak(userId: string) {
  const empty = { current: 0, best: 0, todayDone: false, totalActiveDays: 0, last30: [] as { date: string; count: number }[] };
  if (!mysqlPool) return empty;
  await ensureProgressTables();
  const [attempts]: any = await mysqlPool.query(
    `SELECT submittedAt FROM lms_quiz_attempts
      WHERE userId = ? AND status = 'SUBMITTED' AND submittedAt >= NOW() - INTERVAL 400 DAY`,
    [userId]
  );
  const [done]: any = await mysqlPool.query(
    `SELECT doneOn FROM study_plan_done WHERE userId = ? AND doneOn >= CURDATE() - INTERVAL 400 DAY`,
    [userId]
  );
  const counts = new Map<string, number>();
  for (const r of attempts || []) if (r.submittedAt) counts.set(istDate(r.submittedAt), (counts.get(istDate(r.submittedAt)) || 0) + 1);
  for (const r of done || []) {
    const day = typeof r.doneOn === 'string' ? r.doneOn.slice(0, 10) : istDate(r.doneOn);
    counts.set(day, (counts.get(day) || 0) + 1);
  }

  const today = istDate(new Date());
  const todayDone = counts.has(today);
  // The streak stays alive until today ends, so count back from yesterday when today is still empty
  let current = 0;
  for (let day = todayDone ? today : addDays(today, -1); counts.has(day); day = addDays(day, -1)) current++;

  const days = [...counts.keys()].sort();
  let best = 0;
  let run = 0;
  let prev: string | null = null;
  for (const day of days) {
    run = prev && daysBetween(prev, day) === 1 ? run + 1 : 1;
    best = Math.max(best, run);
    prev = day;
  }

  const last30 = Array.from({ length: 30 }, (_, i) => {
    const date = addDays(today, i - 29);
    return { date, count: counts.get(date) || 0 };
  });
  return { current, best: Math.max(best, current), todayDone, totalActiveDays: days.length, last30 };
}

// ── Leaderboard ──────────────────────────────────────────────────────────────

/** "Aarav Kumar" → "Aarav K." so full names of other students are not shown. */
function shortName(full: string): string {
  const parts = String(full || 'Student').trim().split(/\s+/);
  return parts.length > 1 ? `${parts[0]} ${parts[parts.length - 1][0].toUpperCase()}.` : parts[0];
}

/**
 * Points: for every different test or daily quiz finished, 10 points + up to 10 more for the score
 * (best attempt only, so re-taking the same test does not add points).
 */
export async function getLeaderboard(userId: string, period: 'week' | 'all') {
  if (!mysqlPool) return { period, since: null, rows: [], me: null };
  const since = period === 'week' ? istWeekStart() : null;
  const [rows]: any = await mysqlPool.query(
    `SELECT b.userId, u.fullName, u.avatarUrl,
            COUNT(*) AS tests,
            SUM(10 + LEAST(10, GREATEST(0, ROUND(b.bestPct / 10)))) AS points
       FROM (
         SELECT userId, quizId, MAX(CASE WHEN maxScore > 0 THEN score / maxScore * 100 ELSE 0 END) AS bestPct
           FROM lms_quiz_attempts
          WHERE status = 'SUBMITTED' ${since ? 'AND submittedAt >= ?' : ''}
          GROUP BY userId, quizId
       ) b
       JOIN users u ON u.id = b.userId
      WHERE (u.role IS NULL OR u.role = 'student')
      GROUP BY b.userId, u.fullName, u.avatarUrl
      ORDER BY points DESC, tests DESC, b.userId ASC`,
    since ? [since] : []
  );
  const all = (rows || []).map((r: any, i: number) => ({
    rank: i + 1,
    name: shortName(r.fullName),
    avatarUrl: r.avatarUrl || null,
    points: Number(r.points) || 0,
    tests: Number(r.tests) || 0,
    isMe: r.userId === userId,
  }));
  const me = all.find((r: any) => r.isMe) || null;
  return { period, since: since ? since.toISOString() : null, totalStudents: all.length, rows: all.slice(0, 50), me };
}

// ── Subject of a question (for weak-topic analysis) ─────────────────────────

const SUBJECT_KEYWORDS: [string, RegExp][] = [
  ['Polity', /\b(constitution|article\s*\d+|amendment|parliament|lok sabha|rajya sabha|president|governor|supreme court|high court|fundamental right|directive principle|panchayat|election commission|ordinance|judiciary|schedule|preamble|speaker|cabinet|federal|संविधान|अनुच्छेद|संसद|राज्यपाल|राष्ट्रपति|न्यायालय|पंचायत)\b/i],
  ['Economy', /\b(gdp|inflation|rbi|reserve bank|repo|fiscal|budget|tax|gst|monetary|bank|economic survey|growth rate|poverty|unemployment|niti aayog|export|import|deficit|सकल घरेलू|मुद्रास्फीति|बजट|अर्थव्यवस्था|बैंक)\b/i],
  ['Geography', /\b(river|mountain|plateau|climate|monsoon|soil|latitude|longitude|ocean|desert|lake|delta|glacier|earthquake|volcano|forest cover|mineral|nadi|नदी|पर्वत|जलवायु|मानसून|पठार|मिट्टी)\b/i],
  ['Environment', /\b(biodiversity|ecosystem|wildlife|national park|sanctuary|pollution|climate change|carbon|ozone|wetland|ramsar|iucn|species|cop\d*|emission|पर्यावरण|जैव विविधता|प्रदूषण)\b/i],
  ['Science & Tech', /\b(physics|chemistry|biology|vitamin|disease|virus|bacteria|cell|atom|electron|isro|satellite|rocket|dna|gene|vaccine|acid|element|newton|energy|planet|computer|ai\b|विज्ञान|रोग|विटामिन|उपग्रह)\b/i],
  ['History', /\b(mughal|maurya|gupta|sultanate|british|governor[- ]general|viceroy|revolt|1857|congress session|gandhi|nehru|movement|dynasty|empire|harappa|vedic|buddh|jain|ashoka|freedom struggle|battle|treaty|इतिहास|मौर्य|मुगल|आंदोलन|गांधी|साम्राज्य)\b/i],
  ['Art & Culture', /\b(dance|music|painting|temple architecture|festival|folk|classical|literature|sculpture|madhubani|chhath|kathak|नृत्य|कला|संस्कृति|मधुबनी)\b/i],
  ['Mental Ability', /\b(ratio|percentage|average|probability|series|coding|decoding|blood relation|clock|calendar|simplify|profit|loss|interest|speed|distance|train|पैटर्न|अनुपात|प्रतिशत|औसत)\b/i],
];

const STATE_RE = /\b(bihar|patna|gaya|nalanda|vaishali|mithila|magadh|बिहार|पटना|uttar pradesh|lucknow|prayagraj|उत्तर प्रदेश)\b/i;

export function subjectOf(q: any): string {
  const set = String(q.subject || q.topic || q.section || '').trim();
  if (set) return set;
  const text = [q.questionText, q.questionTextHi, q.optionA, q.optionB, q.optionC, q.optionD].filter(Boolean).join(' ');
  for (const [name, re] of SUBJECT_KEYWORDS) {
    if (re.test(text)) return STATE_RE.test(text) && name !== 'Mental Ability' ? `${name} (State)` : name;
  }
  if (STATE_RE.test(text)) return 'State GK';
  return 'General Studies';
}

// ── Study planner ────────────────────────────────────────────────────────────

type Syllabus = Record<string, string[]>;

const BPSC: Syllabus = {
  'History': ['Ancient India: Harappa to Gupta', 'Medieval India: Sultanate & Mughals', 'Modern India: 1757–1857', 'Freedom Struggle 1885–1947', 'Bihar in the Freedom Struggle', 'Art & Culture of India'],
  'Bihar Special': ['History of Bihar (Magadh, Nalanda, Vaishali)', 'Geography of Bihar: rivers, soil, minerals', 'Economy of Bihar & Economic Survey', 'Bihar government schemes', 'Culture, festivals & folk arts of Bihar'],
  'Polity': ['Constitution: making & Preamble', 'Fundamental Rights & Duties, DPSP', 'Parliament & State Legislature', 'President, Governor, PM & CM', 'Judiciary', 'Panchayati Raj & local bodies', 'Constitutional bodies'],
  'Geography': ['Physical geography basics', 'Indian rivers & drainage', 'Climate & monsoon', 'Soils, vegetation & agriculture', 'Minerals & industries', 'World geography: key places'],
  'Economy': ['Basic concepts: GDP, inflation', 'Banking & RBI', 'Budget & taxation', 'Planning & NITI Aayog', 'Poverty, jobs & schemes', 'Agriculture economy'],
  'General Science': ['Physics in daily life', 'Chemistry basics', 'Human body & diseases', 'Plants & animals', 'Space & technology', 'Environment & ecology'],
  'Mental Ability': ['Percentage, ratio & average', 'Number series & coding', 'Profit, loss & interest', 'Time, speed & work', 'Data interpretation'],
};

const UPPCS: Syllabus = {
  ...BPSC,
  'Bihar Special': [],
  'UP Special': ['History of Uttar Pradesh', 'Geography of UP: rivers, soil, minerals', 'Economy of UP & budget', 'UP government schemes', 'Culture, fairs & folk arts of UP'],
};
delete (UPPCS as any)['Bihar Special'];

const UPSC: Syllabus = {
  'History': ['Ancient India', 'Medieval India', 'Modern India: 1757–1885', 'Freedom Struggle 1885–1947', 'Post-independence India'],
  'Art & Culture': ['Architecture & sculpture', 'Painting, music & dance', 'Religion & philosophy', 'Literature & festivals'],
  'Polity': ['Constitution & Preamble', 'Fundamental Rights, DPSP, Duties', 'Union & State executive', 'Parliament', 'Judiciary', 'Federalism & local bodies', 'Constitutional & statutory bodies'],
  'Geography': ['Geomorphology', 'Climatology', 'Oceanography', 'Indian physical geography', 'Agriculture & resources', 'Mapping: important places'],
  'Economy': ['National income & growth', 'Money, banking & RBI', 'Fiscal policy & budget', 'External sector', 'Agriculture & industry', 'Inclusive growth & schemes'],
  'Environment': ['Ecology & ecosystems', 'Biodiversity & protected areas', 'Climate change & conventions', 'Pollution & laws'],
  'Science & Tech': ['Biology & health', 'Space & defence technology', 'IT, AI & biotech', 'Energy & new technology'],
  'CSAT': ['Reading comprehension', 'Basic numeracy', 'Logical reasoning', 'Data interpretation'],
};

const SYLLABI: Record<string, Syllabus> = { BPSC, BSSC: BPSC, UPPCS, UPSC };

export const PLANNER_EXAMS = Object.keys(SYLLABI);

interface PlanTask { id: string; type: 'study' | 'revision' | 'current_affairs' | 'quiz' | 'mock' | 'answer_writing'; title: string; detail: string; minutes: number; link: string | null }

/** Same plan every time for the same inputs, so nothing but the settings has to be stored. */
export function tasksForDay(plan: { exam: string; examDate: string; startDate: string; hoursPerDay: number }, date: string): { phase: string; tasks: PlanTask[] } {
  const syllabus = SYLLABI[plan.exam] || BPSC;
  const subjects = Object.keys(syllabus).filter(s => syllabus[s].length);
  const dayNo = Math.max(0, daysBetween(plan.startDate, date));
  const left = daysBetween(date, plan.examDate);
  const [y, m, d] = date.split('-').map(Number);
  const weekday = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  const hours = Math.min(12, Math.max(1, plan.hoursPerDay || 3));
  const id = (i: number) => `${date}-${i}`;
  const tasks: PlanTask[] = [];

  tasks.push({ id: id(0), type: 'current_affairs', title: 'Daily Current Affairs', detail: 'Read today\'s news and make short notes', minutes: 30, link: '/current-affairs' });

  if (left < 0) return { phase: 'Exam over', tasks: [] };
  const phase = left <= 15 ? 'Final mock tests' : left <= 60 ? 'Revision' : 'Foundation';

  if (weekday === 0) {
    // Sunday: one full test and revision of the week
    tasks.push({ id: id(1), type: 'mock', title: 'Full-length mock test', detail: 'Attempt one full test in exam time and check the analysis', minutes: 120, link: '/test-series' });
    tasks.push({ id: id(2), type: 'revision', title: 'Revise this week', detail: 'Go through the notes of all subjects you studied this week', minutes: 60, link: null });
    return { phase, tasks };
  }

  const studySlots = hours <= 2 ? 1 : hours <= 4 ? 2 : 3;
  for (let s = 0; s < studySlots; s++) {
    const slot = dayNo * studySlots + s;
    const subject = subjects[slot % subjects.length];
    const topics = syllabus[subject];
    const topic = topics[Math.floor(slot / subjects.length) % topics.length];
    const minutes = Math.round(((hours * 60) - 60) / studySlots / 15) * 15 || 45;
    if (phase === 'Foundation') {
      tasks.push({ id: id(1 + s), type: 'study', title: `${subject}: ${topic}`, detail: 'Read the topic, then write a one-page summary', minutes, link: null });
    } else if (phase === 'Revision') {
      tasks.push({ id: id(1 + s), type: 'revision', title: `Revise ${subject}: ${topic}`, detail: 'Revise from your notes and solve PYQs of this topic', minutes, link: '/pyq' });
    } else if (s === 0) {
      tasks.push({ id: id(1), type: 'mock', title: 'Mock test', detail: 'Attempt a full test, then study every wrong answer', minutes: 120, link: '/test-series' });
    } else {
      tasks.push({ id: id(1 + s), type: 'revision', title: `Quick revision: ${subject}`, detail: 'Only your short notes and wrong answers', minutes, link: null });
    }
  }
  tasks.push({ id: id(5), type: 'quiz', title: 'Daily quiz', detail: 'Solve today\'s quiz to keep your streak', minutes: 15, link: '/daily-quiz' });
  if (weekday === 3 || weekday === 6) {
    tasks.push({ id: id(6), type: 'answer_writing', title: 'Write 2 Mains answers', detail: 'Pick two questions from today\'s topics and upload them for checking', minutes: 40, link: '/student/dashboard' });
  }
  return { phase, tasks };
}

export async function getPlan(userId: string) {
  if (!mysqlPool) return null;
  await ensureProgressTables();
  const [[row]]: any = await mysqlPool.query('SELECT * FROM study_plans WHERE userId = ? LIMIT 1', [userId]);
  if (!row) return null;
  const ymd = (v: any) => (typeof v === 'string' ? v.slice(0, 10) : istDate(v));
  return { exam: String(row.exam), examDate: ymd(row.examDate), startDate: ymd(row.startDate), hoursPerDay: Number(row.hoursPerDay) || 3 };
}

export async function savePlan(userId: string, input: { exam: string; examDate: string; hoursPerDay: number }) {
  if (!mysqlPool) throw new Error('Planner needs the database.');
  await ensureProgressTables();
  const today = istDate(new Date());
  await mysqlPool.query(
    `INSERT INTO study_plans (userId, exam, examDate, startDate, hoursPerDay) VALUES (?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE exam = VALUES(exam), examDate = VALUES(examDate), startDate = VALUES(startDate), hoursPerDay = VALUES(hoursPerDay)`,
    [userId, input.exam, input.examDate, today, input.hoursPerDay]
  );
}

export async function deletePlan(userId: string) {
  if (!mysqlPool) return;
  await ensureProgressTables();
  await mysqlPool.query('DELETE FROM study_plans WHERE userId = ?', [userId]);
}

export async function planDays(userId: string, from: string, count: number) {
  const plan = await getPlan(userId);
  if (!plan) return null;
  const to = addDays(from, count - 1);
  const [doneRows]: any = await mysqlPool!.query(
    'SELECT taskId FROM study_plan_done WHERE userId = ? AND taskId >= ? AND taskId < ?',
    [userId, from, addDays(to, 1)]
  );
  const done = new Set((doneRows || []).map((r: any) => String(r.taskId)));
  const days = Array.from({ length: count }, (_, i) => {
    const date = addDays(from, i);
    const { phase, tasks } = tasksForDay(plan, date);
    return { date, phase, tasks: tasks.map(t => ({ ...t, done: done.has(t.id) })) };
  });
  return { ...plan, daysLeft: Math.max(0, daysBetween(istDate(new Date()), plan.examDate)), days };
}

/** Ticks or unticks a task. Only tasks of today or earlier days can be ticked. */
export async function setTaskDone(userId: string, taskId: string, done: boolean) {
  if (!mysqlPool) throw new Error('Planner needs the database.');
  await ensureProgressTables();
  const date = taskId.slice(0, 10);
  if (date > istDate(new Date())) throw Object.assign(new Error('You can tick a task on its day.'), { status: 400 });
  if (done) {
    await mysqlPool.query('INSERT IGNORE INTO study_plan_done (userId, taskId, doneOn) VALUES (?, ?, ?)', [userId, taskId, istDate(new Date())]);
  } else {
    await mysqlPool.query('DELETE FROM study_plan_done WHERE userId = ? AND taskId = ?', [userId, taskId]);
  }
}
