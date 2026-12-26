-- How each student did on each question (Practice Lab, phases 3 and 4): powers "no repeats",
-- "practise my weak topics", the progress page and the daily review queue.
-- Run ONCE on the server, after a backup and after 2027_05_practice_tests.sql:
--   mysqldump -u <user> -p <db> > ~/backups/pre-question-stats-$(date +%F).sql
--   mysql -u <user> -p <db> < backend/migrations/2027_06_user_question_stats.sql
-- Safe to re-run: the CREATE uses IF NOT EXISTS. No existing table is changed.

CREATE TABLE IF NOT EXISTS user_question_stats (
  user_id        VARCHAR(255) NOT NULL,
  question_id    VARCHAR(255) NOT NULL,              -- lms_questions.id
  attempts       INT          NOT NULL DEFAULT 0,    -- times answered (skipped ones do not count)
  correct        INT          NOT NULL DEFAULT 0,
  wrong          INT          NOT NULL DEFAULT 0,
  last_correct   TINYINT(1)   NULL,                  -- result of the latest answer
  last_seen_at   DATETIME(3)  NOT NULL,
  interval_days  INT          NULL,                  -- current gap of the review schedule
  next_review_at DATETIME(3)  NULL,                  -- NULL = nothing to review
  PRIMARY KEY (user_id, question_id),
  KEY idx_uqs_review (user_id, next_review_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
