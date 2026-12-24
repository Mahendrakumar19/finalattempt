-- Orbit360 (orbit360.in): Login with Final Attempt, bookmarks, reading streak and compilation PDFs.
-- Run ONCE on the server, after a backup:
--   mysqldump -u <user> -p <db> > ~/backups/pre-orbit360-$(date +%F).sql
--   mysql -u <user> -p <db> < backend/migrations/2027_02_orbit360.sql
-- Safe to re-run: every CREATE uses IF NOT EXISTS. Nothing existing is changed.
-- Until this has run, /api/orbit/v1/auth/* and /api/orbit/v1/me/* answer 503; the public routes work without it.

-- One-time sign-in codes (60 seconds, single use). Only the SHA-256 of the code is stored.
CREATE TABLE IF NOT EXISTS orbit_login_codes (
  code_hash    CHAR(64)     NOT NULL PRIMARY KEY,
  user_id      VARCHAR(36)  NOT NULL,
  redirect_uri VARCHAR(255) NOT NULL,
  expires_at   DATETIME(3)  NOT NULL,
  used_at      DATETIME(3)  NULL,
  created_at   DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  KEY idx_orbit_codes_expiry (expires_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS orbit_bookmarks (
  user_id    VARCHAR(36)  NOT NULL,
  article_id VARCHAR(191) NOT NULL,              -- current_affair_articles.id
  created_at DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (user_id, article_id),
  KEY idx_orbit_bookmarks_user_time (user_id, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- One row per signed-in reader per IST day they read; the streak is worked out from these.
CREATE TABLE IF NOT EXISTS orbit_reading_days (
  user_id VARCHAR(36) NOT NULL,
  day     DATE        NOT NULL,
  PRIMARY KEY (user_id, day)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Compilation PDFs (Phase 5). One row per compilation and language.
-- A new file is a draft (private bucket) until an admin publishes it; public_url is what readers get.
CREATE TABLE IF NOT EXISTS orbit_compilation_pdfs (
  compilation_id    VARCHAR(191) NOT NULL,             -- current_affair_compilations.id
  lang              CHAR(2)      NOT NULL,             -- 'en' or 'hi'
  status            VARCHAR(12)  NOT NULL DEFAULT 'DRAFT', -- GENERATING | DRAFT | FAILED | PUBLISHED
  draft_key         VARCHAR(255) NULL,                 -- object key in the private bucket
  public_url        VARCHAR(500) NULL,                 -- set while published
  pages             INT          NULL,
  bytes             INT          NULL,
  article_count     INT          NULL,
  english_only      INT          NULL,             -- Hindi book: stories that have no Hindi text yet
  source_updated_at VARCHAR(40)  NULL,                 -- the compilation's updatedAt when the draft was made
  error             TEXT         NULL,
  generated_at      DATETIME(3)  NULL,
  published_at      DATETIME(3)  NULL,
  published_by      VARCHAR(36)  NULL,
  PRIMARY KEY (compilation_id, lang)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
