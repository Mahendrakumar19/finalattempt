-- Question bank tags (Practice Lab, phase 1): a three-level topic tree and one tag row per question.
-- Run ONCE on the server, after a backup:
--   mysqldump -u <user> -p <db> > ~/backups/pre-question-tags-$(date +%F).sql
--   mysql -u <user> -p <db> < backend/migrations/2027_04_question_tags.sql
-- Safe to re-run: every CREATE uses IF NOT EXISTS. Nothing existing is changed:
-- lms_questions is not altered, tags live in their own table keyed by the question id.
-- Until this has run, /api/question-tags/admin/* answers 503. The topic tree rows are filled
-- in by the backend itself (from backend/data/questionTaxonomy.ts) the first time it is used.

-- Subject → topic → micro-topic. Ids are dot-separated and never renamed ("pol.fr.writs").
CREATE TABLE IF NOT EXISTS question_taxonomy (
  id         VARCHAR(100) NOT NULL PRIMARY KEY,
  parent_id  VARCHAR(100) NULL,
  level      TINYINT      NOT NULL,              -- 1 subject, 2 topic, 3 micro-topic
  name_en    VARCHAR(255) NOT NULL,
  name_hi    VARCHAR(255) NOT NULL,
  exams      VARCHAR(100) NOT NULL DEFAULT 'UPSC,BPSC',
  sort_order INT          NOT NULL DEFAULT 0,
  is_active  TINYINT(1)   NOT NULL DEFAULT 1,
  updated_at DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  KEY idx_qtax_parent (parent_id, sort_order)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- One row per question in lms_questions.
CREATE TABLE IF NOT EXISTS question_tags (
  question_id    VARCHAR(255) NOT NULL PRIMARY KEY, -- lms_questions.id
  exam           VARCHAR(20)  NULL,                 -- UPSC | BPSC | NULL (general)
  subject_id     VARCHAR(100) NULL,
  topic_id       VARCHAR(100) NULL,
  micro_topic_id VARCHAR(100) NULL,
  source_type    VARCHAR(20)  NOT NULL DEFAULT 'FA_TEST', -- FA_TEST | PYQ | NCERT | CA | DAILY_QUIZ
  pyq_year       SMALLINT     NULL,
  ca_year        SMALLINT     NULL,
  ca_month       TINYINT      NULL,
  difficulty     TINYINT      NULL,                 -- 1 easy, 2 medium, 3 hard
  skill          VARCHAR(20)  NULL,                 -- FACT | CONCEPT | APPLICATION
  confidence     DECIMAL(4,3) NULL,                 -- 0–1, from the tagger
  status         VARCHAR(20)  NOT NULL DEFAULT 'AUTO', -- AUTO | NEEDS_REVIEW | REVIEWED | FAILED
  tagged_by      VARCHAR(100) NULL,                 -- 'ai' or the reviewer's user id
  note           VARCHAR(500) NULL,
  created_at     DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at     DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  KEY idx_qtags_tree (subject_id, topic_id, micro_topic_id),
  KEY idx_qtags_source (exam, source_type, pyq_year),
  KEY idx_qtags_review (status, confidence)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
