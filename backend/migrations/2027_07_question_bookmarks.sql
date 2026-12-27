-- Questions a student saved in PYQ Samagra ("Saved" filter and the star on each question).
-- Run ONCE on the server, after a backup:
--   mysqldump -u <user> -p <db> > ~/backups/pre-question-bookmarks-$(date +%F).sql
--   mysql -u <user> -p <db> < backend/migrations/2027_07_question_bookmarks.sql
-- Safe to re-run: the CREATE uses IF NOT EXISTS. No existing table is changed.

CREATE TABLE IF NOT EXISTS user_question_bookmarks (
  user_id     VARCHAR(255) NOT NULL,
  question_id VARCHAR(255) NOT NULL,                -- lms_questions.id
  created_at  DATETIME(3)  NOT NULL,
  PRIMARY KEY (user_id, question_id),
  KEY idx_uqb_user_time (user_id, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
