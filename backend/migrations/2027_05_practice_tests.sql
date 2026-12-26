-- Practice tests (Practice Lab, phase 2): a test a student builds from previous year questions by topic.
-- One row is one test and its single sitting; "take again" makes a new row with the same questions.
-- Run ONCE on the server, after a backup and after 2027_04_question_tags.sql:
--   mysqldump -u <user> -p <db> > ~/backups/pre-practice-tests-$(date +%F).sql
--   mysql -u <user> -p <db> < backend/migrations/2027_05_practice_tests.sql
-- Safe to re-run: the CREATE uses IF NOT EXISTS. No existing table is changed.

CREATE TABLE IF NOT EXISTS practice_tests (
  id               VARCHAR(64)  NOT NULL PRIMARY KEY,   -- "pt_" + random hex
  user_id          VARCHAR(255) NOT NULL,
  title            VARCHAR(300) NOT NULL,
  title_hi         VARCHAR(300) NULL,
  exam             VARCHAR(20)  NULL,                   -- exam code, NULL = all exams
  config           JSON         NULL,                   -- what the student chose (topics, years, difficulty, ...)
  question_ids     JSON         NOT NULL,               -- lms_questions ids in the order shown
  answers          JSON         NULL,                   -- { questionId: "A".."E" }
  status           VARCHAR(20)  NOT NULL DEFAULT 'READY', -- READY | IN_PROGRESS | SUBMITTED
  time_limit_mins  INT          NOT NULL DEFAULT 30,
  started_at       DATETIME(3)  NULL,
  expires_at       DATETIME(3)  NULL,
  submitted_at     DATETIME(3)  NULL,
  score            DECIMAL(8,2) NULL,
  max_score        DECIMAL(8,2) NULL,
  correct_count    INT          NULL,
  incorrect_count  INT          NULL,
  unanswered_count INT          NULL,
  time_taken_secs  INT          NULL,
  created_at       DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at       DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  KEY idx_practice_user (user_id, created_at),
  KEY idx_practice_open (status, expires_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
