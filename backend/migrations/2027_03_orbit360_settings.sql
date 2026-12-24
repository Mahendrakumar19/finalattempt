-- Orbit360 site settings (banners, pinned story, promo, social links, videos), edited in the FA admin.
-- Optional: the backend makes this table itself the first time an admin saves the settings.
-- Safe to re-run.
CREATE TABLE IF NOT EXISTS orbit_settings (
  setting_key VARCHAR(64)  NOT NULL PRIMARY KEY,
  value       MEDIUMTEXT   NOT NULL,
  updated_at  DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  updated_by  VARCHAR(36)  NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
