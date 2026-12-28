-- PYQ Samagra, new design: students start with their name and mobile number (no OTP), and every question
-- tag gets a question type and an "answer worked out by AI" flag.
-- Run ONCE on the server, after a backup:
--   mysqldump -u <user> -p <db> > ~/backups/pre-samagra-guests-$(date +%F).sql
--   mysql -u <user> -p <db> < backend/migrations/2027_09_samagra_guests_and_question_types.sql
-- The CREATEs are safe to re-run. The ALTER is not: if it says "Duplicate column name", it has already run.
-- Until this has run, the name-and-number start answers 503 and the two new tag fields are not saved;
-- everything else keeps working.

-- Students who started PYQ Samagra with a name and number: the leads list in the admin panel.
CREATE TABLE IF NOT EXISTS samagra_guests (
  id          VARCHAR(40)  NOT NULL PRIMARY KEY,      -- "g_" + random hex; also their user id in the practice tables
  name        VARCHAR(80)  NOT NULL,
  mobile      VARCHAR(10)  NOT NULL,
  user_id     VARCHAR(255) NULL,                      -- set once they log in with OTP: their record moved to that account
  visits      INT          NOT NULL DEFAULT 1,
  ip          VARCHAR(64)  NULL,
  created_at  DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  last_seen_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE KEY uq_sg_mobile (mobile),
  KEY idx_sg_created (created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- One row per browser the student started on; only a hash of the token is kept.
CREATE TABLE IF NOT EXISTS samagra_guest_tokens (
  token_hash  CHAR(64)     NOT NULL PRIMARY KEY,
  guest_id    VARCHAR(40)  NOT NULL,
  created_at  DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  KEY idx_sgt_guest (guest_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

ALTER TABLE question_tags
  ADD COLUMN question_type VARCHAR(30) NULL AFTER skill,             -- DIRECT | STATEMENT | ASSERTION_REASON | MATCH | CHRONOLOGY | NUMERICAL | MAP
  ADD COLUMN ai_answer     TINYINT(1)  NOT NULL DEFAULT 0 AFTER question_type; -- 1: the answer was worked out by AI, not an official key
