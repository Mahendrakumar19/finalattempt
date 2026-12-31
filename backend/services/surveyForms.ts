/**
 * Forms the admin makes in the CMS (surveys, registrations, enquiries). A form is a list of questions kept as JSON;
 * students answer it at /forms/<slug> without a login. When the form asks for it, each new mobile number that answers
 * also becomes a lead. Questions and options taken out of a form that already has answers are kept aside, so the old
 * answers can still be read.
 */
import crypto from 'crypto';
import { mysqlPool } from '../db';
import { alertService } from './alertService';
import { ReviewError } from './reviewError';
import { cleanMobile, cleanName } from './samagraGuests';

export const TYPES = ['SHORT', 'LONG', 'CHOICE', 'MULTI', 'DROPDOWN', 'RATING', 'NUMBER', 'DATE', 'NAME', 'MOBILE', 'EMAIL', 'HEADING'] as const;
export type QuestionType = (typeof TYPES)[number];
export const STATUSES = ['DRAFT', 'LIVE', 'CLOSED'] as const;
export type FormStatus = (typeof STATUSES)[number];
const PICKS: QuestionType[] = ['CHOICE', 'MULTI', 'DROPDOWN'];
const ONCE: QuestionType[] = ['NAME', 'MOBILE', 'EMAIL']; // a lead has one of each

export interface Option { id: string; text: string; text_hi: string }
export interface Question {
  id: string; type: QuestionType; label: string; label_hi: string; help: string; help_hi: string; required: boolean;
  options: Option[]; other: boolean; leadExam: boolean; showIf: { q: string; options: string[] } | null; oldOptions?: Option[];
}
export interface Definition {
  title: string; title_hi: string; intro: string; intro_hi: string; thanks: string; thanks_hi: string;
  closesOn: string; maxResponses: number; makeLeads: boolean; oncePerMobile: boolean; questions: Question[]; removed: Question[];
}
export type Answer = string | number | string[];
type Answers = Record<string, Answer>;

/** A refusal of a student's answers; the form page shows it at the question. */
export class AnswerError extends ReviewError {
  constructor(message: string, public code: string, public question = '', status = 400) { super(message, status); }
}

const MOST_ROWS = 20_000;
const PAGE_SIZE = 25;
const OTHER = 'other:';

let tables: Promise<unknown> | null = null;
async function q<T = any>(sql: string, params: unknown[] = []): Promise<T> {
  if (!mysqlPool) throw new ReviewError('The database is not connected.', 503);
  tables ??= mysqlPool.query(`
    CREATE TABLE IF NOT EXISTS survey_forms (
      id         VARCHAR(36)  NOT NULL PRIMARY KEY,
      slug       VARCHAR(80)  NOT NULL UNIQUE,
      status     VARCHAR(10)  NOT NULL,
      definition MEDIUMTEXT   NOT NULL,
      created_at DATETIME(3)  NOT NULL,
      updated_at DATETIME(3)  NOT NULL
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`)
    .then(() => mysqlPool!.query(`
    CREATE TABLE IF NOT EXISTS survey_responses (
      id         BIGINT       NOT NULL AUTO_INCREMENT PRIMARY KEY,
      form_id    VARCHAR(36)  NOT NULL,
      lang       VARCHAR(2)   NOT NULL,
      answers    MEDIUMTEXT   NOT NULL,
      name       VARCHAR(60)  NOT NULL DEFAULT '',
      mobile     VARCHAR(10)  NOT NULL DEFAULT '',
      email      VARCHAR(190) NOT NULL DEFAULT '',
      once_key   VARCHAR(20)  NULL,
      user_id    VARCHAR(191) NULL,
      created_at DATETIME(3)  NOT NULL,
      UNIQUE KEY uq_survey_once (form_id, once_key),
      KEY idx_survey_form (form_id, id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`))
    .catch(err => { tables = null; throw err; });
  await tables;
  const [rows] = await mysqlPool.query(sql, params);
  return rows as T;
}

// ─── Reading a form sent by the admin ───

const line = (v: unknown, max: number) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const block = (v: unknown, max: number) => String(v ?? '').replace(/\r\n?/g, '\n').trim().slice(0, max);
const idOf = (v: unknown) => (/^[a-z0-9_]{1,24}$/i.test(String(v ?? '')) ? String(v) : '');
const words = (q: Question) => q.label || q.label_hi;

function readDefinition(raw: any): Definition {
  const def: Definition = {
    title: line(raw?.title, 150), title_hi: line(raw?.title_hi, 150), intro: block(raw?.intro, 1500), intro_hi: block(raw?.intro_hi, 1500),
    thanks: block(raw?.thanks, 500), thanks_hi: block(raw?.thanks_hi, 500),
    closesOn: /^\d{4}-\d{2}-\d{2}$/.test(raw?.closesOn || '') ? raw.closesOn : '', maxResponses: Math.max(0, Math.min(MOST_ROWS, Math.floor(Number(raw?.maxResponses)) || 0)),
    makeLeads: raw?.makeLeads === true, oncePerMobile: raw?.oncePerMobile === true, questions: [], removed: [],
  };
  if (!def.title) throw new ReviewError('Write a title for the form.');
  const list = Array.isArray(raw?.questions) ? raw.questions : [];
  if (list.length > 80) throw new ReviewError('A form can have up to 80 questions.');
  const seen = new Set<string>();
  for (const [i, x] of list.entries()) {
    const id = idOf(x?.id), type = TYPES.find(t => t === x?.type);
    if (!id || seen.has(id) || !type) throw new ReviewError(`Question ${i + 1} could not be read. Remove it and add it again.`);
    const picks = PICKS.includes(type), optionIds = new Set<string>();
    const options: Option[] = !picks ? [] : (Array.isArray(x.options) ? x.options : []).slice(0, 100)
      .map((o: any) => ({ id: idOf(o?.id), text: line(o?.text, 200), text_hi: line(o?.text_hi, 200) }))
      .filter((o: Option) => o.id && (o.text || o.text_hi) && !optionIds.has(o.id) && optionIds.add(o.id));
    const from = def.questions.find(p => p.id === x.showIf?.q);
    const need = from && PICKS.includes(from.type) && Array.isArray(x.showIf?.options) ? from.options.filter(o => x.showIf.options.includes(o.id)).map(o => o.id) : [];
    def.questions.push({
      id, type, label: line(x.label, 300), label_hi: line(x.label_hi, 300), help: line(x.help, 300), help_hi: line(x.help_hi, 300),
      required: type !== 'HEADING' && x.required === true, options, other: (type === 'CHOICE' || type === 'MULTI') && x.other === true, leadExam: picks && x.leadExam === true,
      showIf: from && need.length ? { q: from.id, options: need } : null,
    });
    seen.add(id);
  }
  return def;
}

/** What stops a form from being given to students; empty when it is ready. */
export function problemsOf(def: Definition): string[] {
  const out: string[] = [], asked = def.questions.filter(x => x.type !== 'HEADING');
  if (!asked.length) out.push('Add at least one question.');
  def.questions.forEach((x, i) => {
    if (!words(x)) out.push(`Write the text of question ${i + 1}.`);
    if (PICKS.includes(x.type) && x.options.length + (x.other ? 1 : 0) < 2) out.push(`Question ${i + 1} needs at least two options.`);
  });
  for (const t of ONCE) if (def.questions.filter(x => x.type === t).length > 1) out.push(`Keep only one "${{ NAME: 'Name', MOBILE: 'Mobile number', EMAIL: 'Email' }[t as string]}" question.`);
  const always = (t: QuestionType) => def.questions.some(x => x.type === t && x.required && !x.showIf);
  if (def.makeLeads && !(always('NAME') && always('MOBILE'))) out.push('To add answers to Leads, the form needs a required name and a required mobile number that every student sees.');
  if (def.oncePerMobile && !always('MOBILE')) out.push('For one response per mobile number, the form needs a required mobile number that every student sees.');
  return out;
}

// ─── Forms ───

interface FormRow { id: string; slug: string; status: FormStatus; def: Definition; createdAt: string; updatedAt: string }
const toForm = (r: any): FormRow => ({ id: r.id, slug: r.slug, status: r.status, def: JSON.parse(r.definition), createdAt: new Date(r.created_at).toISOString(), updatedAt: new Date(r.updated_at).toISOString() });

async function formBy(column: 'id' | 'slug', value: string): Promise<FormRow> {
  const rows = await q<any[]>(`SELECT * FROM survey_forms WHERE ${column} = ?`, [value]);
  if (!rows.length) throw new ReviewError('This form was not found. It may have been deleted.', 404);
  return toForm(rows[0]);
}
const countOf = async (id: string) => Number((await q<any[]>('SELECT COUNT(*) n FROM survey_responses WHERE form_id = ?', [id]))[0].n);
const slugOf = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60).replace(/-+$/, '');

async function freeSlug(wanted: string, own = ''): Promise<string> {
  const base = slugOf(wanted) || `form-${crypto.randomBytes(3).toString('hex')}`;
  const taken = new Set((await q<any[]>('SELECT id, slug FROM survey_forms WHERE slug LIKE ?', [`${base}%`])).filter(r => r.id !== own).map(r => r.slug));
  let slug = base;
  for (let n = 2; taken.has(slug); n++) slug = `${base}-${n}`;
  return slug;
}

const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
const isOpen = (f: FormRow, count: number) => f.status === 'LIVE' && !(f.def.closesOn && f.def.closesOn < today()) && !(f.def.maxResponses && count >= f.def.maxResponses);

export async function listForms() {
  const forms = (await q<any[]>('SELECT * FROM survey_forms ORDER BY updated_at DESC')).map(toForm);
  const counts = new Map((await q<any[]>('SELECT form_id, COUNT(*) n, MAX(created_at) last FROM survey_responses GROUP BY form_id')).map(r => [r.form_id, r]));
  return forms.map(f => {
    const c = counts.get(f.id), n = Number(c?.n || 0);
    return { id: f.id, slug: f.slug, status: f.status, title: f.def.title, questions: f.def.questions.filter(x => x.type !== 'HEADING').length, makeLeads: f.def.makeLeads,
      open: isOpen(f, n), responses: n, lastResponse: c?.last ? new Date(c.last).toISOString() : null, updatedAt: f.updatedAt };
  });
}

export async function openForm(id: string) {
  const f = await formBy('id', id);
  const { removed, ...definition } = f.def;
  return { id: f.id, slug: f.slug, status: f.status, updatedAt: f.updatedAt, responses: await countOf(id), definition, problems: problemsOf(f.def) };
}

export async function createForm(raw: unknown): Promise<string> {
  const def = readDefinition(raw), id = crypto.randomUUID(), now = new Date();
  await q('INSERT INTO survey_forms (id, slug, status, definition, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)', [id, await freeSlug(def.title), 'DRAFT', JSON.stringify(def), now, now]);
  return id;
}

export async function copyForm(id: string): Promise<string> {
  const { def } = await formBy('id', id);
  return createForm({ ...def, title: `${def.title} (copy)`.slice(0, 150), closesOn: '' });
}

/** Saves the form as edited from the version last read (updatedAt). A form students can open must stay complete. */
export async function saveForm(id: string, body: any) {
  const old = await formBy('id', id), def = readDefinition(body?.definition), count = await countOf(id);
  if (body?.updatedAt !== old.updatedAt) throw new ReviewError('This form was changed somewhere else after you opened it. Open it again, then repeat your change.', 409);
  if (old.status === 'LIVE') { const p = problemsOf(def); if (p.length) throw new ReviewError(p[0]); }
  if (count) {
    const now = new Map(def.questions.map(x => [x.id, x]));
    for (const was of old.def.questions) {
      const x = now.get(was.id);
      if (!x) { if (was.type !== 'HEADING') def.removed.push(was); continue; }
      if (x.type !== was.type) throw new ReviewError(`The kind of "${words(was)}" cannot be changed, because students have answered it. Add a new question instead.`);
      const gone = [...was.options, ...(was.oldOptions || [])].filter(o => !x.options.some(y => y.id === o.id));
      if (gone.length) x.oldOptions = gone;
    }
    def.removed.push(...(old.def.removed || []).filter(x => !now.has(x.id) && !def.removed.some(y => y.id === x.id)));
  }
  // The address is fixed once students may have it
  const wanted = slugOf(String(body?.slug ?? ''));
  const slug = old.status === 'DRAFT' && !count && wanted && wanted !== old.slug ? await freeSlug(wanted, id) : old.slug;
  const r = await q<any>('UPDATE survey_forms SET slug = ?, definition = ?, updated_at = ? WHERE id = ? AND updated_at = ?', [slug, JSON.stringify(def), new Date(), id, new Date(old.updatedAt)]);
  if (!r.affectedRows) throw new ReviewError('This form was changed somewhere else after you opened it. Open it again, then repeat your change.', 409);
  return openForm(id);
}

export async function setStatus(id: string, status: unknown) {
  const next = STATUSES.find(s => s === status), f = await formBy('id', id);
  if (!next) throw new ReviewError('Unknown status.');
  if (next === 'DRAFT' && await countOf(id)) throw new ReviewError('This form has responses, so it cannot go back to a draft. Close it instead.');
  if (next === 'LIVE') { const p = problemsOf(f.def); if (p.length) throw new ReviewError(p[0]); }
  await q('UPDATE survey_forms SET status = ?, updated_at = ? WHERE id = ?', [next, new Date(), id]);
  return openForm(id);
}

export async function deleteForm(id: string): Promise<void> {
  await formBy('id', id);
  await q('DELETE FROM survey_responses WHERE form_id = ?', [id]);
  await q('DELETE FROM survey_forms WHERE id = ?', [id]);
}

// ─── Students ───

export async function publicForm(slug: string) {
  const f = await formBy('slug', slug), open = isOpen(f, f.def.maxResponses ? await countOf(f.id) : 0);
  if (f.status === 'DRAFT') throw new ReviewError('This form was not found.', 404);
  const { title, title_hi, intro, intro_hi, thanks, thanks_hi, makeLeads, questions } = f.def;
  return { slug: f.slug, open, title, title_hi, intro, intro_hi, thanks, thanks_hi, makeLeads, questions: open ? questions.map(({ oldOptions, leadExam, ...x }) => x) : [] };
}

/** One answer in the shape it is kept in, or null when it is empty. Throws when it is not valid. */
function readAnswer(x: Question, v: unknown): Answer | null {
  const bad = (code: string, message: string) => new AnswerError(message, code, x.id);
  if (PICKS.includes(x.type)) {
    const out: string[] = [];
    for (const p of Array.isArray(v) ? v.slice(0, 101) : []) {
      if (typeof p !== 'string') continue;
      if (x.other && p.startsWith(OTHER)) { const t = line(p.slice(OTHER.length), 200); if (!t) throw bad('OTHER', 'Write your answer for "Other".'); if (!out.some(o => o.startsWith(OTHER))) out.push(OTHER + t); }
      else if (x.options.some(o => o.id === p)) { if (!out.includes(p)) out.push(p); }
      else throw bad('CHANGED', 'The form was changed. Open it again, then answer.');
    }
    if (x.type !== 'MULTI' && out.length > 1) throw bad('ONE', 'Choose only one option.');
    return out.length ? out : null;
  }
  const s = typeof v === 'string' || typeof v === 'number' ? String(v).trim() : '';
  if (!s) return null;
  switch (x.type) {
    case 'RATING': if (!/^[1-5]$/.test(s)) throw bad('RATING', 'Choose a rating from 1 to 5.'); return Number(s);
    case 'NUMBER': if (!/^-?\d{1,12}(\.\d{1,4})?$/.test(s)) throw bad('NUMBER', 'Enter a number.'); return Number(s);
    case 'DATE': if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || isNaN(Date.parse(s))) throw bad('DATE', 'Enter a valid date.'); return s;
    case 'NAME': { const n = cleanName(s); if (!n) throw bad('REQUIRED', 'Enter your name.'); return n; }
    case 'MOBILE': { const m = cleanMobile(s); if (!m) throw bad('MOBILE', 'Enter a valid 10-digit mobile number.'); return m; }
    case 'EMAIL': if (s.length > 190 || !/^[^\s@<>"']+@[^\s@<>"']+\.[^\s@<>"']{2,}$/.test(s)) throw bad('EMAIL', 'Enter a valid email address.'); return s.toLowerCase();
    default: { const max = x.type === 'LONG' ? 3000 : 300; if (s.length > max) throw bad('LONG', `Keep the answer within ${max} letters.`); return x.type === 'LONG' ? block(s, max) : line(s, max); }
  }
}

const showing = (x: Question, a: Answers) => !x.showIf || (Array.isArray(a[x.showIf.q]) && (a[x.showIf.q] as string[]).some(o => x.showIf!.options.includes(o)));
const leadId = (responseId: number) => `lead-form-${responseId}`;

export async function saveResponse(slug: string, body: any, userId: string | null): Promise<void> {
  const f = await formBy('slug', slug);
  if (f.status === 'DRAFT') throw new ReviewError('This form was not found.', 404);
  if (!isOpen(f, f.def.maxResponses ? await countOf(f.id) : 0)) throw new AnswerError('This form no longer takes answers.', 'CLOSED', '', 409);
  const answers: Answers = {};
  for (const x of f.def.questions) {
    if (x.type === 'HEADING' || !showing(x, answers)) continue; // an answer to a hidden question is left out
    const v = readAnswer(x, body?.answers?.[x.id]);
    if (v !== null) answers[x.id] = v;
    else if (x.required) throw new AnswerError(`Answer this question: ${words(x)}`, 'REQUIRED', x.id);
  }
  if (!Object.keys(answers).length) throw new AnswerError('Answer at least one question.', 'EMPTY');
  const of = (t: QuestionType) => String(answers[f.def.questions.find(x => x.type === t)?.id || ''] ?? '');
  const name = of('NAME'), mobile = of('MOBILE'), email = of('EMAIL');
  let id: number;
  try {
    const r = await q<any>('INSERT INTO survey_responses (form_id, lang, answers, name, mobile, email, once_key, user_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
      [f.id, body?.lang === 'hi' ? 'hi' : 'en', JSON.stringify(answers), name, mobile, email, f.def.oncePerMobile ? mobile : null, userId, new Date()]);
    id = Number(r.insertId);
  } catch (err: any) {
    if (err?.code === 'ER_DUP_ENTRY') throw new AnswerError('This form was already filled with this mobile number.', 'ALREADY', f.def.questions.find(x => x.type === 'MOBILE')?.id, 409);
    throw err;
  }
  // The answers are safe by now, so a problem with the lead does not stop the student; the admin can add it by hand
  if (f.def.makeLeads) await addLead(f, id, answers, true).catch(err => console.error('[SurveyForms] lead not added:', err?.message || err));
}

const optionText = (x: Question, id: string) => (id.startsWith(OTHER) ? id.slice(OTHER.length) : (o => (o ? o.text || o.text_hi : id))([...x.options, ...(x.oldOptions || [])].find(o => o.id === id)));
const show = (x: Question, v: Answer | undefined) => (v === undefined ? '' : Array.isArray(v) ? v.map(o => optionText(x, o)).join(', ') : String(v));

/** One lead for a mobile number in a form. Returns false when that number is a lead of this form already. */
async function addLead(f: FormRow, responseId: number, answers: Answers, alert: boolean): Promise<boolean> {
  const all = [...f.def.questions, ...(f.def.removed || [])], of = (t: QuestionType) => all.filter(x => x.type === t).map(x => answers[x.id]).find(Boolean);
  const mobile = String(of('MOBILE') || ''), email = String(of('EMAIL') || ''), name = String(of('NAME') || 'No name');
  if (!mobile) throw new ReviewError('This response has no mobile number, so it cannot become a lead.');
  const same = await q<any[]>('SELECT id FROM survey_responses WHERE form_id = ? AND mobile = ?', [f.id, mobile]);
  if ((await q<any[]>('SELECT id FROM leads WHERE id IN (?)', [same.map(r => leadId(r.id))])).length) return false;
  const exam = f.def.questions.filter(x => x.leadExam).map(x => show(x, answers[x.id])).filter(Boolean).join(', ');
  const targetExam = `${exam ? `${exam} · ` : ''}Form: ${f.def.title}`.slice(0, 250);
  await q('INSERT INTO leads (id, fullName, mobile, email, targetExam, status, createdAt) VALUES (?, ?, ?, ?, ?, ?, ?)', [leadId(responseId), name, mobile, email || null, targetExam, 'New', new Date().toISOString()]);
  if (alert) alertService.notifyNewLead({ fullName: name, mobile, email: email || undefined, targetExam }).catch(() => {});
  return true;
}

// ─── Results ───

export interface Filter { days: number; search: string }
interface Row { id: number; lang: string; name: string; mobile: string; email: string; loggedIn: boolean; createdAt: string; answers: Answers }

const toRow = (r: any): Row => ({ id: Number(r.id), lang: r.lang, name: r.name, mobile: r.mobile, email: r.email, loggedIn: Boolean(r.user_id), createdAt: new Date(r.created_at).toISOString(), answers: JSON.parse(r.answers) });
const asked = (f: FormRow) => [...f.def.questions.filter(x => x.type !== 'HEADING').map(x => ({ ...x, gone: false })), ...(f.def.removed || []).map(x => ({ ...x, gone: true }))];

async function rowsOf(f: FormRow, filter: Filter): Promise<Row[]> {
  const params: unknown[] = [f.id], since = filter.days > 0 ? ' AND created_at >= ?' : '';
  if (since) params.push(new Date(Date.now() - filter.days * 86_400_000));
  const rows = (await q<any[]>(`SELECT * FROM survey_responses WHERE form_id = ?${since} ORDER BY id DESC LIMIT ${MOST_ROWS}`, params)).map(toRow);
  const find = filter.search.trim().toLowerCase(), questions = asked(f);
  return find ? rows.filter(r => questions.some(x => show(x, r.answers[x.id]).toLowerCase().includes(find))) : rows;
}

const filled = (f: FormRow, r: Row) => asked(f).filter(x => r.answers[x.id] !== undefined).map(x => ({ id: x.id, label: words(x), type: x.type, value: show(x, r.answers[x.id]) }));
const one = (n: number) => Math.round(n * 10) / 10;

export async function results(id: string, filter: Filter, page: number) {
  const f = await formBy('id', id), rows = await rowsOf(f, filter);
  const pages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE)), at = Math.min(Math.max(1, Math.floor(page) || 1), pages), shown = rows.slice((at - 1) * PAGE_SIZE, at * PAGE_SIZE);
  const leads = new Set(shown.length ? (await q<any[]>('SELECT id FROM leads WHERE id IN (?)', [shown.map(r => leadId(r.id))])).map(r => r.id) : []);
  const summary = asked(f).map(x => {
    const given = rows.map(r => r.answers[x.id]).filter(v => v !== undefined), base = { id: x.id, label: words(x), type: x.type, gone: x.gone, answered: given.length };
    if (PICKS.includes(x.type)) {
      const lists = given.filter(Array.isArray) as string[][];
      const bars = [...x.options, ...(x.oldOptions || [])].map(o => ({ label: o.text || o.text_hi, count: lists.filter(l => l.includes(o.id)).length }));
      if (x.other) bars.push({ label: 'Other', count: lists.filter(l => l.some(o => o.startsWith(OTHER))).length });
      return { ...base, bars };
    }
    const n = given.filter(v => typeof v === 'number') as number[];
    if (x.type === 'RATING') return { ...base, average: n.length ? one(n.reduce((a, b) => a + b, 0) / n.length) : null, bars: [5, 4, 3, 2, 1].map(s => ({ label: `${s} out of 5`, count: n.filter(v => v === s).length })) };
    if (x.type === 'NUMBER') return { ...base, average: n.length ? one(n.reduce((a, b) => a + b, 0) / n.length) : null, least: n.length ? n.reduce((a, b) => Math.min(a, b)) : null, most: n.length ? n.reduce((a, b) => Math.max(a, b)) : null };
    return { ...base, samples: ['SHORT', 'LONG'].includes(x.type) ? given.slice(0, 5).map(String) : [] };
  });
  return {
    form: { id: f.id, slug: f.slug, title: f.def.title, status: f.status }, total: rows.length, page: at, pages, summary,
    items: shown.map(r => ({ id: r.id, name: r.name, mobile: r.mobile, email: r.email, lang: r.lang, loggedIn: r.loggedIn, createdAt: r.createdAt, inLeads: leads.has(leadId(r.id)), answers: filled(f, r) })),
  };
}

async function responseBy(id: number): Promise<{ row: Row; form: FormRow }> {
  const rows = await q<any[]>('SELECT * FROM survey_responses WHERE id = ?', [id]);
  if (!rows.length) throw new ReviewError('These answers were deleted.', 404);
  return { row: toRow(rows[0]), form: await formBy('id', rows[0].form_id) };
}
export async function oneResponse(id: number) {
  const { row, form } = await responseBy(id);
  return { form: form.def.title, createdAt: row.createdAt, answers: filled(form, row) };
}
export async function responseToLead(id: number): Promise<void> {
  const { row, form } = await responseBy(id);
  if (!await addLead(form, id, row.answers, false)) throw new ReviewError('This mobile number is already in Leads from this form.', 409);
}
export async function deleteResponse(id: number): Promise<void> {
  if (!(await q<any>('DELETE FROM survey_responses WHERE id = ?', [id])).affectedRows) throw new ReviewError('These answers were already deleted.', 404);
}

export async function resultsCsv(id: string, filter: Filter): Promise<{ name: string; csv: string }> {
  const f = await formBy('id', id), questions = asked(f), rows = await rowsOf(f, filter);
  // A leading = + - or @ would run as a formula when the file is opened in Excel
  const cell = (v: unknown) => { const s = String(v ?? ''); return `"${(typeof v === 'number' ? s : s.replace(/^(?=[=+\-@\t])/, "'")).replace(/"/g, '""')}"`; };
  const head = ['Date', ...questions.map(x => `${words(x)}${x.gone ? ' (removed)' : ''}`), 'Form language', 'Logged in'];
  const lines = rows.map(r => [new Date(r.createdAt).toLocaleString('en-CA', { timeZone: 'Asia/Kolkata', hour12: false }), ...questions.map(x => (typeof r.answers[x.id] === 'number' ? r.answers[x.id] : show(x, r.answers[x.id]))), r.lang, r.loggedIn ? 'Yes' : 'No']);
  return { name: f.slug, csv: `\ufeff${[head, ...lines].map(l => l.map(cell).join(',')).join('\r\n')}` };
}
