import fs from 'fs';
import path from 'path';

/**
 * Read a setting from process.env, or straight from the .env file when the process was started
 * without it (e.g. pm2 restarted without --update-env). Several names can be given; the first
 * one that has a value wins, so common spellings of the same key all work.
 */
const CANDIDATE_FILES = [
  path.resolve(process.cwd(), '.env'),
  path.resolve(process.cwd(), 'backend/.env'),
  path.resolve(__dirname, '../.env'),
  path.resolve(__dirname, '../../.env'),
  '/var/www/finalattempt/backend/.env',
  '/var/www/finalattempt/.env',
];

let fileCache: { at: number; vars: Record<string, string> } | null = null;

function fileVars(): Record<string, string> {
  if (fileCache && Date.now() - fileCache.at < 60000) return fileCache.vars;
  const vars: Record<string, string> = {};
  for (const p of CANDIDATE_FILES) {
    try {
      if (!fs.existsSync(p)) continue;
      for (const line of fs.readFileSync(p, 'utf8').split(/\r?\n/)) {
        const m = line.match(/^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);
        if (!m || vars[m[1]]) continue;
        const value = m[2].replace(/\s+#.*$/, '').replace(/^['"]|['"]$/g, '').trim();
        if (value) vars[m[1]] = value;
      }
    } catch {}
  }
  fileCache = { at: Date.now(), vars };
  return vars;
}

export function readEnv(...names: string[]): string {
  for (const n of names) {
    const v = process.env[n];
    if (v && v.trim()) return v.trim().replace(/^['"]|['"]$/g, '');
  }
  const vars = fileVars();
  for (const n of names) if (vars[n]) return vars[n];
  return '';
}

/** Comma-separated list setting, e.g. GROQ_API_KEYS=k1,k2 */
export function readEnvList(...names: string[]): string[] {
  const out: string[] = [];
  for (const n of names) {
    const v = readEnv(n);
    if (v) out.push(...v.split(',').map(s => s.trim()).filter(s => s.length > 5));
  }
  return Array.from(new Set(out));
}
