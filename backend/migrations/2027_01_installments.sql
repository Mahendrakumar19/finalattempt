-- Installment payments + course access suspension.
-- Run ONCE on the server, after a backup:
--   mysqldump -u <user> -p <db> > ~/backups/pre-installments-$(date +%F).sql
--   mysql -u <user> -p <db> < backend/migrations/2027_01_installments.sql
-- Safe to re-run: every CREATE uses IF NOT EXISTS; the ALTER statements fail harmlessly
-- with "Duplicate column name" when already applied (run with: mysql --force ...).
-- Do NOT use `prisma db push`: schema.prisma does not know every live column.

-- One student + one course/test series = one plan.
CREATE TABLE IF NOT EXISTS installment_plans (
  id                 VARCHAR(36)  NOT NULL PRIMARY KEY,
  user_id            VARCHAR(36)  NOT NULL,
  item_type          ENUM('course','test_series') NOT NULL,
  course_id          VARCHAR(100) NOT NULL,          -- lms_courses.id or TestSeries.id
  item_title         VARCHAR(255) NOT NULL,
  total_amount       INT          NOT NULL,          -- paise, price snapshot at enrolment
  installment_count  TINYINT      NOT NULL,
  start_date         DATE         NOT NULL,          -- IST date of installment 1
  status             ENUM('pending_first','active','completed','suspended','cancelled') NOT NULL DEFAULT 'pending_first',
  open_flag          TINYINT      NULL DEFAULT 1,    -- 1 while pending_first/active/suspended, NULL when closed
  payment_mode       ENUM('online','offline','mixed') NOT NULL DEFAULT 'online',
  created_by         VARCHAR(36)  NULL,              -- admin id when an admin created the plan
  consent_method     ENUM('online_checkbox','paper_signed','admin_recorded') NOT NULL,
  policy_version     VARCHAR(20)  NOT NULL,
  policy_accepted_at DATETIME(3)  NOT NULL,
  policy_accepted_ip VARCHAR(64)  NULL,
  access_override    TINYINT(1)   NOT NULL DEFAULT 0, -- admin granted access before installment 1 was complete
  created_at         DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at         DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  UNIQUE KEY uq_plan_open (user_id, course_id, open_flag),
  KEY idx_plan_user (user_id),
  KEY idx_plan_course_status (course_id, status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS installments (
  id                VARCHAR(36) NOT NULL PRIMARY KEY,
  plan_id           VARCHAR(36) NOT NULL,
  seq_no            TINYINT     NOT NULL,
  amount            INT         NOT NULL,            -- paise
  paid_amount       INT         NOT NULL DEFAULT 0,  -- paise, sum of allocations
  due_date          DATE        NOT NULL,            -- IST
  original_due_date DATE        NULL,
  status            ENUM('due','partial','paid','waived','cancelled') NOT NULL DEFAULT 'due',
  paid_at           DATETIME(3) NULL,
  created_at        DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at        DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  UNIQUE KEY uq_inst_plan_seq (plan_id, seq_no),
  KEY idx_inst_due (status, due_date),
  CONSTRAINT fk_inst_plan FOREIGN KEY (plan_id) REFERENCES installment_plans(id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Every rupee received, online or offline, any amount.
CREATE TABLE IF NOT EXISTS installment_payments (
  id                  VARCHAR(36)  NOT NULL PRIMARY KEY,
  plan_id             VARCHAR(36)  NOT NULL,
  user_id             VARCHAR(36)  NOT NULL,
  amount              INT          NOT NULL,         -- paise
  currency            CHAR(3)      NOT NULL DEFAULT 'INR',
  method              ENUM('razorpay','cash','upi_direct','bank_transfer','cheque','other') NOT NULL,
  status              ENUM('created','captured','failed','refunded','voided') NOT NULL DEFAULT 'created',
  razorpay_order_id   VARCHAR(64)  NULL,
  razorpay_payment_id VARCHAR(64)  NULL,
  reference_no        VARCHAR(100) NULL,             -- UPI UTR / cheque no. / bank ref
  receipt_no          VARCHAR(30)  NULL,
  collected_by        VARCHAR(36)  NULL,
  received_on         DATE         NULL,
  note                VARCHAR(500) NULL,
  source              ENUM('checkout_verify','webhook','admin_entry') NULL,
  failure_reason      VARCHAR(255) NULL,
  voided_at           DATETIME(3)  NULL,
  voided_by           VARCHAR(36)  NULL,
  void_reason         VARCHAR(255) NULL,
  created_at          DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  captured_at         DATETIME(3)  NULL,
  UNIQUE KEY uq_pay_rzp_order (razorpay_order_id),
  UNIQUE KEY uq_pay_rzp_payment (razorpay_payment_id),
  UNIQUE KEY uq_pay_receipt (receipt_no),
  UNIQUE KEY uq_pay_reference (method, reference_no),
  KEY idx_pay_plan (plan_id, status),
  KEY idx_pay_day (method, received_on)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS installment_payment_allocations (
  id             BIGINT      NOT NULL AUTO_INCREMENT PRIMARY KEY,
  payment_id     VARCHAR(36) NOT NULL,
  installment_id VARCHAR(36) NOT NULL,
  amount         INT         NOT NULL,
  created_at     DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE KEY uq_alloc (payment_id, installment_id),
  KEY idx_alloc_inst (installment_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS receipt_counters (
  year    SMALLINT NOT NULL PRIMARY KEY,
  last_no INT      NOT NULL DEFAULT 0
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS razorpay_webhook_events (
  event_id     VARCHAR(64) NOT NULL PRIMARY KEY,
  event_type   VARCHAR(50) NOT NULL,
  entity_id    VARCHAR(64) NULL,
  received_at  DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  processed_at DATETIME(3) NULL,
  result       VARCHAR(50) NULL
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS reminder_log (
  id                BIGINT       NOT NULL AUTO_INCREMENT PRIMARY KEY,
  installment_id    VARCHAR(36)  NOT NULL,
  reminder_type     VARCHAR(20)  NOT NULL,           -- D_MINUS_5, D_MINUS_1, D_DUE, D_PLUS_2, D_PLUS_5, SUSPENDED, RESTORED, MANUAL
  channel           ENUM('email','in_app','admin') NOT NULL,
  due_date_snapshot DATE         NOT NULL,
  status            ENUM('pending','sent','failed','skipped') NOT NULL DEFAULT 'pending',
  error             VARCHAR(255) NULL,
  sent_at           DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE KEY uq_reminder (installment_id, reminder_type, channel, due_date_snapshot)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS access_suspensions (
  id             VARCHAR(36)  NOT NULL PRIMARY KEY,
  user_id        VARCHAR(36)  NOT NULL,
  course_id      VARCHAR(100) NOT NULL,
  plan_id        VARCHAR(36)  NULL,
  installment_id VARCHAR(36)  NULL,
  reason         ENUM('installment_overdue','admin_manual') NOT NULL,
  suspended_at   DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  suspended_by   VARCHAR(36)  NULL,
  restored_at    DATETIME(3)  NULL,
  restored_by    VARCHAR(36)  NULL,
  restore_reason ENUM('payment','admin_manual','waiver') NULL,
  open_flag      TINYINT      NULL DEFAULT 1,        -- NULL once restored
  UNIQUE KEY uq_susp_open (user_id, course_id, open_flag),
  KEY idx_susp_user (user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS user_notifications (
  id         VARCHAR(36)  NOT NULL PRIMARY KEY,
  user_id    VARCHAR(36)  NULL,                       -- NULL for admin notifications
  audience   ENUM('student','admin') NOT NULL,
  type       VARCHAR(40)  NOT NULL,
  title      VARCHAR(255) NOT NULL,
  message    TEXT         NOT NULL,
  action_url VARCHAR(500) NULL,
  ref_id     VARCHAR(36)  NULL,
  read_at    DATETIME(3)  NULL,
  created_at DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  KEY idx_un_user (user_id, read_at),
  KEY idx_un_admin (audience, read_at, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Access gate: suspension is a flag, enrollments and progress are never deleted.
ALTER TABLE lms_enrollments ADD COLUMN accessStatus ENUM('active','suspended') NOT NULL DEFAULT 'active';
ALTER TABLE lms_enrollments ADD COLUMN suspendedAt DATETIME NULL;
ALTER TABLE lms_enrollments ADD COLUMN installmentPlanId VARCHAR(36) NULL;

-- Test series entitlements can be suspended too (every check filters status = 'ACTIVE').
ALTER TABLE user_entitlements MODIFY COLUMN status ENUM('ACTIVE','EXPIRED','REVOKED','SUPERSEDED','SUSPENDED') NOT NULL DEFAULT 'ACTIVE';

-- How many monthly installments a course / test series allows (NULL or < 2 = no installment option).
ALTER TABLE lms_courses ADD COLUMN installmentMonths TINYINT NULL;
ALTER TABLE TestSeries ADD COLUMN installmentMonths TINYINT NULL;

-- Where an account came from.
ALTER TABLE users ADD COLUMN accountSource ENUM('self','admin_offline') NOT NULL DEFAULT 'self';
ALTER TABLE users ADD COLUMN createdBy VARCHAR(36) NULL;
