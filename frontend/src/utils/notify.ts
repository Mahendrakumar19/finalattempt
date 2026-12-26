'use client';

import { sileo } from 'sileo';

/**
 * One place for the small messages shown after an action (saved, deleted, failed…),
 * shown as toasts instead of the browser's blocking alert().
 *
 *   notify.success('Test saved')
 *   notify.error('Upload failed', 'The file is larger than 20 MB')
 *   notify('Deleted successfully')        // picks the colour from the words
 *   notify.promise(save(), { loading: 'Saving…', success: 'Saved', error: 'Could not save' })
 */

type Kind = 'success' | 'error' | 'warning' | 'info';

const ERROR_WORDS = /\b(fail(s|ed|ure)?|errors?|could ?n[o']t|cannot|can't|unable|invalid|denied|not (allowed|found|authori[sz]ed|reached|valid|supported)|(was|were|is|are|has|have) not( been)? \w+ed|not \w+ed\b|not (sent|done|made|saved|deleted|copied)|expired|went wrong|rejected|refused|timed? ?out|unauthori[sz]ed|forbidden|blocked|too (large|big|long))\b|nahi hu[aei]|nahi ho (saka|paya)|असफल|त्रुटि|विफल|नहीं हो सका/i;
const SUCCESS_STRONG = /\b(success(ful(ly)?)?|successfully)\b|✅|✓|सफल/i;
const WARNING_WORDS = /^\s*(please|select|choose|enter|add|pick|fill|provide|write|type|upload a|at least|no|nothing)\b|\balready uses\b|\b(is|are) required\b|\brequired\b|\bmust\b|\bfirst\b|cannot be empty|\bno \w+( \w+)? (selected|chosen|found|available|yet)\b|\b(has|have) no\b|bhariye|kijiye|कृपया/i;
const SUCCESS_WORDS = /\b(saved|created|updated|deleted|removed|uploaded|copied|published|unpublished|sent|resent|added|imported|exported|done|completed?|issued|voided|approved|restored|cleared|generated|scheduled|assigned|reset|synced|replaced|moved|renamed|enabled|disabled|activated|deactivated|duplicated|revoked|linked|enrolled|ready)\b/i;

/** Colour from the words of a message, for the many old alert() texts */
export function kindOf(message: string): Kind {
  if (ERROR_WORDS.test(message)) return 'error';
  if (SUCCESS_STRONG.test(message)) return 'success';
  if (WARNING_WORDS.test(message)) return 'warning';
  if (SUCCESS_WORDS.test(message)) return 'success';
  return 'info';
}

function text(value: unknown): string {
  if (value instanceof Error) return value.message;
  if (typeof value === 'string') return value;
  if (value == null) return '';
  try { return typeof value === 'object' ? JSON.stringify(value) : String(value); } catch { return String(value); }
}

/** The toast's small pill holds a word or two; the message itself goes below it */
const LABEL: Record<Kind, string> = { success: 'Success', error: 'Error', warning: 'Attention', info: 'Info' };

function parts(kind: Kind, message: string): { title: string; description?: string } {
  const clean = message.trim();
  if (clean.length <= 26 && !clean.includes('\n')) return { title: clean };
  return { title: LABEL[kind], description: clean };
}

function show(kind: Kind, title: unknown, description?: unknown) {
  if (typeof window === 'undefined') return '';
  const shown = description === undefined
    ? parts(kind, text(title))
    : { title: text(title), description: text(description) || undefined };
  if (!shown.title) return '';
  // Errors stay a little longer so they can be read
  const duration = kind === 'error' ? 7000 : kind === 'warning' ? 5500 : 4000;
  return sileo[kind]({ ...shown, duration });
}

function notify(message: unknown) {
  return show(kindOf(text(message)), message);
}

notify.success = (title: unknown, description?: unknown) => show('success', title, description);
notify.error = (title: unknown, description?: unknown) => show('error', title, description);
notify.warning = (title: unknown, description?: unknown) => show('warning', title, description);
notify.info = (title: unknown, description?: unknown) => show('info', title, description);

/** "Saving…" that turns into the result when the work ends; returns the work's own promise */
notify.promise = <T,>(work: Promise<T> | (() => Promise<T>), labels: { loading: string; success: string | ((data: T) => string); error: string | ((err: unknown) => string) }) =>
  sileo.promise(work, {
    loading: { title: labels.loading },
    success: (data: T) => ({ title: typeof labels.success === 'function' ? labels.success(data) : labels.success }),
    error: (err: unknown) => ({ title: typeof labels.error === 'function' ? labels.error(err) : labels.error, description: text(err) || undefined }),
  });

export { notify };
export default notify;
