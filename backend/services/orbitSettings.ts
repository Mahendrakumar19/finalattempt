/** Reading and saving the Orbit360 site settings (the checks live in orbitSiteClean.ts). */
import { mysqlPool } from '../db';
import { cleanSite, EMPTY_SITE, type OrbitSite } from './orbitSiteClean';
export { ORBIT_PAGES } from './orbitSiteClean';

const CREATE = `CREATE TABLE IF NOT EXISTS orbit_settings (
  setting_key VARCHAR(64)  NOT NULL PRIMARY KEY,
  value       MEDIUMTEXT   NOT NULL,
  updated_at  DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  updated_by  VARCHAR(36)  NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`;

export async function readSite(): Promise<OrbitSite> {
  if (!mysqlPool) return EMPTY_SITE;
  try {
    const [rows]: any = await mysqlPool.query("SELECT value, updated_at, updated_by FROM orbit_settings WHERE setting_key = 'site'");
    if (!rows?.length) return EMPTY_SITE;
    let parsed: any = {};
    try { parsed = JSON.parse(rows[0].value); } catch { /* a broken row reads as empty */ }
    return { ...EMPTY_SITE, ...cleanSite(parsed), updatedAt: rows[0].updated_at ? new Date(rows[0].updated_at).toISOString() : null, updatedBy: rows[0].updated_by || null };
  } catch (err: any) {
    if (err?.code === 'ER_NO_SUCH_TABLE') return EMPTY_SITE;
    throw err;
  }
}

export async function saveSite(input: any, userId: string): Promise<OrbitSite> {
  if (!mysqlPool) throw new Error('Database not connected');
  const clean = cleanSite(input);
  const sql = "INSERT INTO orbit_settings (setting_key, value, updated_by) VALUES ('site', ?, ?) ON DUPLICATE KEY UPDATE value = VALUES(value), updated_by = VALUES(updated_by)";
  try {
    await mysqlPool.query(sql, [JSON.stringify(clean), userId]);
  } catch (err: any) {
    if (err?.code !== 'ER_NO_SUCH_TABLE') throw err;
    // First save: the table is made here, as the FA backend does for its own tables
    await mysqlPool.query(CREATE);
    await mysqlPool.query(sql, [JSON.stringify(clean), userId]);
  }
  return readSite();
}
