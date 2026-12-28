-- How many times each Orbit360 (orbit360.in) story has been read. One row per story slug.
-- Safe to run more than once.
CREATE TABLE IF NOT EXISTS orbit_article_views (
  slug VARCHAR(191) NOT NULL,
  views INT UNSIGNED NOT NULL DEFAULT 0,
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (slug)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
