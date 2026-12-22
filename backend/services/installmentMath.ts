// Pure installment arithmetic. No database access, so it can be unit tested on its own.

export interface ScheduleRow {
  seqNo: number;
  amountPaise: number;
  dueDate: string; // YYYY-MM-DD (IST)
}

/** Today's date in India as YYYY-MM-DD. */
export function istToday(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}

function parseYmd(ymd: string): { y: number; m: number; d: number } {
  const [y, m, d] = ymd.split('-').map(Number);
  return { y, m, d };
}

function fmt(y: number, m: number, d: number): string {
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

/** Adds whole months; a day past the end of the target month is clamped (31 Jan + 1 = 28/29 Feb). */
export function addMonthsClamped(ymd: string, months: number): string {
  const { y, m, d } = parseYmd(ymd);
  const total = (m - 1) + months;
  const ty = y + Math.floor(total / 12);
  const tm = ((total % 12) + 12) % 12 + 1;
  const lastDay = new Date(Date.UTC(ty, tm, 0)).getUTCDate();
  return fmt(ty, tm, Math.min(d, lastDay));
}

/** Adds (or subtracts) days to a YYYY-MM-DD date. */
export function addDays(ymd: string, days: number): string {
  const { y, m, d } = parseYmd(ymd);
  const t = new Date(Date.UTC(y, m - 1, d + days));
  return fmt(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate());
}

/** Whole days from `from` to `to` (positive when `to` is later). */
export function daysBetween(from: string, to: string): number {
  const a = parseYmd(from), b = parseYmd(to);
  return Math.round((Date.UTC(b.y, b.m - 1, b.d) - Date.UTC(a.y, a.m - 1, a.d)) / 86400000);
}

/**
 * Splits a price into `months` installments: each is floor(price / months) and the remainder goes
 * into the last one, so the parts always add up to the price exactly.
 * Whole-rupee prices are split in rupees (₹10,000 / 3 = 3,333 + 3,333 + 3,334); a price with paise
 * is split in paise.
 */
export function buildSchedule(totalPaise: number, months: number, startDate: string): ScheduleRow[] {
  if (!Number.isInteger(totalPaise) || totalPaise <= 0) throw new Error('Price must be a positive whole number of paise.');
  if (!Number.isInteger(months) || months < 2 || months > 36) throw new Error('Installment count must be between 2 and 36.');
  const unit = totalPaise % 100 === 0 && totalPaise / 100 >= months ? 100 : 1;
  const units = totalPaise / unit;
  if (units < months) throw new Error('Price is too small to split into that many installments.');
  const base = Math.floor(units / months);
  const last = units - base * (months - 1);
  const rows = Array.from({ length: months }, (_, i) => ({
    seqNo: i + 1,
    amountPaise: (i === months - 1 ? last : base) * unit,
    dueDate: addMonthsClamped(startDate, i),
  }));
  const sum = rows.reduce((s, r) => s + r.amountPaise, 0);
  if (sum !== totalPaise) throw new Error('Schedule does not add up to the price.');
  return rows;
}

export interface AllocatableInstallment {
  id: string;
  seqNo: number;
  amount: number;
  paidAmount: number;
  status: string;
}

/**
 * Spreads a payment over the unpaid installments, oldest first.
 * Returns how much goes to each installment; `leftover` is what could not be placed (overpayment).
 */
export function allocatePayment(installments: AllocatableInstallment[], amountPaise: number) {
  let remaining = amountPaise;
  const parts: { installmentId: string; amount: number; becomesPaid: boolean }[] = [];
  const open = installments
    .filter(i => i.status === 'due' || i.status === 'partial')
    .sort((a, b) => a.seqNo - b.seqNo);
  for (const inst of open) {
    if (remaining <= 0) break;
    const owed = inst.amount - inst.paidAmount;
    if (owed <= 0) continue;
    const take = Math.min(owed, remaining);
    parts.push({ installmentId: inst.id, amount: take, becomesPaid: take === owed });
    remaining -= take;
  }
  return { parts, leftover: remaining };
}

/** Reminder that applies today for an unpaid installment, or null. Later stages win, so a server that was down does not send three at once. */
export type ReminderType = 'D_MINUS_5' | 'D_MINUS_1' | 'D_DUE' | 'D_PLUS_2' | 'D_PLUS_5';
export const GRACE_DAYS = 7;

export function reminderStage(dueDate: string, today: string): ReminderType | null {
  const diff = daysBetween(dueDate, today); // positive = overdue
  if (diff >= GRACE_DAYS) return null;     // suspension handles it
  if (diff >= 5) return 'D_PLUS_5';
  if (diff >= 2) return 'D_PLUS_2';
  if (diff >= 0) return 'D_DUE';
  if (diff >= -1) return 'D_MINUS_1';
  if (diff >= -5) return 'D_MINUS_5';
  return null;
}

export function isPastGrace(dueDate: string, today: string): boolean {
  return daysBetween(dueDate, today) >= GRACE_DAYS;
}

/** Parses free-text durations like "6 Months", "1 Year", "12 months" into a month count. */
export function monthsFromDurationText(text: unknown): number | null {
  const s = String(text || '').toLowerCase();
  const m = s.match(/(\d+)\s*(month|mon|mahine|maah)/);
  if (m) return Number(m[1]);
  const y = s.match(/(\d+)\s*(year|yr|saal)/);
  if (y) return Number(y[1]) * 12;
  return null;
}

export function rupees(paise: number): string {
  const r = paise / 100;
  return '₹' + r.toLocaleString('en-IN', { minimumFractionDigits: r % 1 ? 2 : 0, maximumFractionDigits: 2 });
}
